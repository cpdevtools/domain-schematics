import type { Tree } from '@angular-devkit/schematics';
import { readJson, updateJson, upsertJson } from '@cpdevtools/schematics-kit';
import { setJsonValue } from '@cpdevtools/ts-dev-utilities/json';
import { workspacePackages, type PackageJson, type WorkspacePackage } from './packages';
import { ENTRY_POINTS } from './rules';
import { normalizeFolder, packageName, type DomainPackagesConfig } from './workspace';

/**
 * Adds `"./<entry>": "./<entry>/index.ts"` to a package's `exports`, keeping the entries in layer
 * order after the main one.
 */
export function addPackageEntryPoint(tree: Tree, packageDir: string, entry: string): void {
  updateJson<PackageJson>(tree, `${packageDir}/package.json`, (pkg) => {
    const current = pkg.exports ?? { '.': './index.ts' };
    if (current[`./${entry}`]) return;
    const entries = Object.entries({ ...current, [`./${entry}`]: `./${entry}/index.ts` });
    entries.sort(([a], [b]) => rank(a) - rank(b));
    pkg.exports = Object.fromEntries(entries);
  });
}

function rank(key: string): number {
  if (key === '.') return -1;
  const i = (ENTRY_POINTS as readonly string[]).indexOf(key.replace(/^\.\//, ''));
  return i === -1 ? ENTRY_POINTS.length : i;
}

/**
 * Maps a package in the root `tsconfig.json`: `<name>` to `./<dir>/index.ts` and, for a domain,
 * `<name>/*` to `./<dir>/*`. Sheriff follows imports between packages only through these.
 */
export function addRootTsconfigPaths(
  tree: Tree,
  name: string,
  dir: string,
  options: { wildcard?: boolean; main?: string } = {},
): void {
  const main = options.main ?? 'index.ts';
  updateJson<{ compilerOptions?: { paths?: Record<string, string[]> } }>(
    tree,
    'tsconfig.json',
    (ts) => {
      ts.compilerOptions ??= {};
      const paths = (ts.compilerOptions.paths ??= {});
      paths[name] ??= [`./${dir}/${main}`];
      if (options.wildcard ?? true) paths[`${name}/*`] ??= [`./${dir}/*`];
    },
  );
}

/** Removes a package's entries from the root `tsconfig.json` `paths`. */
export function removeRootTsconfigPaths(tree: Tree, name: string): void {
  updateJson<{ compilerOptions?: { paths?: Record<string, string[]> } }>(
    tree,
    'tsconfig.json',
    (ts) => {
      const paths = ts.compilerOptions?.paths;
      if (!paths) return;
      delete paths[name];
      delete paths[`${name}/*`];
    },
  );
}

/**
 * Creates a package's `tsconfig.spec.json` if it has none, with `rootDir` at the workspace root: the
 * packages it depends on resolve through their workspace links, to sources outside it. Its `paths`
 * map nothing but a publishable package's own name to its sources, added to what is there, so its
 * test build compiles one copy of it (through node_modules it would load a second).
 */
export function writeSpecConfig(tree: Tree, ws: DomainPackagesConfig, pkg: WorkspacePackage): void {
  const self = workspacePackages(tree, ws).find((p) => p.dir === pkg.dir) ?? pkg;
  const up = '../'.repeat(self.dir.split('/').length);
  upsertJson<{ extends?: string; compilerOptions?: Record<string, unknown> }>(
    tree,
    `${self.dir}/tsconfig.spec.json`,
    {
      extends: './tsconfig.json',
      compilerOptions: { rootDir: up.replace(/\/$/, '') || '.', paths: {} },
    },
    (spec) => {
      if (!self.publishable) return;
      spec.compilerOptions ??= {};
      const paths = (spec.compilerOptions.paths ?? {}) as Record<string, string[]>;
      spec.compilerOptions.paths = { ...paths, [`${self.name}/*`]: ['./*/index.ts'] };
    },
  );
}

/** The app folders (`apps/*` with a `package.json`). */
export function appDirs(tree: Tree, ws: DomainPackagesConfig): string[] {
  if (!tree.exists(`${ws.apps}`) && tree.getDir(ws.apps).subdirs.length === 0) return [];
  return tree
    .getDir(ws.apps)
    .subdirs.map((sub) => `${ws.apps}/${sub}`)
    .filter((dir) => tree.exists(`${dir}/package.json`));
}

/**
 * Wires a new workspace package into an app: the dependency, the spec tsconfig `paths` (so the test
 * build compiles it from source), and the dev server's `prebundle.exclude` in `angular.json` (so the
 * dev server compiles it from source too): the app's own, else the app's project in the root one.
 */
export function wireApp(
  tree: Tree,
  ws: DomainPackagesConfig,
  appDir: string,
  pkg: { name: string; dir: string; kind: 'domain' | 'lib'; main?: string },
): void {
  updateJson<PackageJson>(tree, `${appDir}/package.json`, (p) => {
    p.dependencies ??= {};
    p.dependencies[pkg.name] ??= 'workspace:*';
  });
  const specPath = `${appDir}/tsconfig.spec.json`;
  if (tree.exists(specPath)) {
    const up = '../'.repeat(appDir.split('/').length);
    updateJson<{ compilerOptions?: { paths?: Record<string, string[]> } }>(
      tree,
      specPath,
      (spec) => {
        spec.compilerOptions ??= {};
        const paths = (spec.compilerOptions.paths ??= {});
        paths[pkg.name] ??= [`${up}${pkg.dir}/${pkg.main ?? 'index.ts'}`];
        if (pkg.kind === 'domain') paths[`${pkg.name}/*`] ??= [`${up}${pkg.dir}/*/index.ts`];
      },
    );
  }
  // The app's own `angular.json`; else the root one, where the app's project is the one whose
  // `root` is the app's folder.
  const own = `${appDir}/angular.json`;
  if (tree.exists(own)) excludeFromPrebundle(tree, own, pkg.name, () => true);
  else if (tree.exists('angular.json')) {
    const root = normalizeFolder(appDir);
    excludeFromPrebundle(
      tree,
      'angular.json',
      pkg.name,
      (project) => typeof project.root === 'string' && normalizeFolder(project.root) === root,
    );
  }
}

interface AngularProject {
  root?: string;
  architect?: Record<string, { options?: Record<string, unknown> }>;
}

/** Adds a package to the dev server's `prebundle.exclude` of the projects of an `angular.json`. */
function excludeFromPrebundle(
  tree: Tree,
  angularPath: string,
  name: string,
  isApp: (project: AngularProject) => boolean,
): void {
  updateJson<{ projects?: Record<string, AngularProject> }>(tree, angularPath, (angular) => {
    for (const project of Object.values(angular.projects ?? {})) {
      const serve = project.architect?.serve;
      if (!serve || !isApp(project)) continue;
      serve.options ??= {};
      const prebundle = (serve.options.prebundle ??= { exclude: [] }) as
        { exclude?: string[] } | boolean;
      if (typeof prebundle !== 'object') continue;
      prebundle.exclude ??= [];
      if (!prebundle.exclude.includes(name)) {
        prebundle.exclude = [...prebundle.exclude, name].sort();
      }
    }
  });
}

/** `wireApp` for every app in the workspace. */
export function wireApps(
  tree: Tree,
  ws: DomainPackagesConfig,
  pkg: { name: string; dir: string; kind: 'domain' | 'lib'; main?: string },
): void {
  for (const appDir of appDirs(tree, ws)) wireApp(tree, ws, appDir, pkg);
}

/**
 * Adds a workspace dependency to a package, as `workspace:*`, in alphabetical place: before the
 * first dependency that sorts after it, the others staying where they are.
 */
export function addWorkspaceDependency(tree: Tree, packageDir: string, name: string): void {
  const path = `${packageDir}/package.json`;
  const dependencies = readJson<PackageJson>(tree, path).dependencies;
  if (dependencies?.[name] !== undefined) return;
  const entries = Object.entries(dependencies ?? {});
  const at = entries.findIndex(([key]) => key > name);
  entries.splice(at === -1 ? entries.length : at, 0, [name, 'workspace:*']);
  tree.overwrite(
    path,
    setJsonValue(tree.readText(path), ['dependencies'], Object.fromEntries(entries)),
  );
}

/** The package name a domain has (`<scope><domain>`), as a convenience for the schematics. */
export function domainPackageName(ws: DomainPackagesConfig, domain: string): string {
  return packageName(ws, domain);
}

/**
 * Makes sure a package declares a dependency, in the given sections, with the workspace's version
 * of it (or `version`) when it is not declared anywhere yet.
 */
export function ensureDependency(
  tree: Tree,
  packageDir: string,
  name: string,
  version: string,
  sections: ('dependencies' | 'devDependencies' | 'peerDependencies')[] = ['dependencies'],
): void {
  updateJson<PackageJson>(tree, `${packageDir}/package.json`, (p) => {
    const declared =
      p.dependencies?.[name] ?? p.devDependencies?.[name] ?? p.peerDependencies?.[name] ?? version;
    for (const section of sections) {
      p[section] ??= {};
      p[section]![name] ??= declared;
    }
  });
}
