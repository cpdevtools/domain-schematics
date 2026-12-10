import type { Tree } from '@angular-devkit/schematics';
import { posix } from 'node:path';
import {
  type ExportDeclaration,
  type ExportSpecifier,
  type ImportDeclaration,
  type ImportSpecifier,
  Node,
  Project,
  QuoteKind,
  type SourceFile,
  SyntaxKind,
  ts,
} from 'ts-morph';
import { readJsonIfExists } from '@cpdevtools/schematics-kit';
import { packageOfPath, type PackageJson, type WorkspacePackage } from './packages';
import {
  domainMayUse,
  isEntryPoint,
  layerMayImport,
  type DomainRules,
  type EntryPoint,
  type ModuleType,
} from './rules';
import { isInFolder, normalizeFolder, type DomainPackagesConfig } from './workspace';

/** The module (Sheriff's unit) a file belongs to. */
export interface ModuleInfo {
  /** The module folder, relative to the root, no trailing slash (`packages/cart/feature/cart-page`). */
  readonly dir: string;
  readonly type: ModuleType;
  readonly package?: WorkspacePackage;
  /** For a domain package module: its domain. */
  readonly domain?: string;
  /** For a domain package module: the entry point (layer or `testing`) it sits in. */
  readonly entryPoint?: EntryPoint;
}

export interface WorkspaceFiles {
  readonly tree: Tree;
  readonly ws: DomainPackagesConfig;
  readonly packages: readonly WorkspacePackage[];
}

const SOURCE_EXT = /\.(m|c)?ts$/;

/** Whether a tree path is a TypeScript source the schematics work on. */
export function isSourceFile(path: string): boolean {
  return SOURCE_EXT.test(path) && !path.endsWith('.d.ts') && !path.includes('/node_modules/');
}

/** Strips a leading slash (tree paths carry one, workspace paths do not). */
export function cleanPath(path: string): string {
  return path.replace(/^\/+/, '');
}

/**
 * The module of a file: within a package, the nearest ancestor folder that has an `index.ts`,
 * because Sheriff makes a module of every such folder; a layer folder is one even without.
 */
export function moduleOf(files: WorkspaceFiles, path: string): ModuleInfo {
  const file = cleanPath(path);
  const pkg = packageOfPath(files.packages, file);
  const dir = posix.dirname(file);
  if (!pkg) {
    return { dir: barrelDir(files, dir, undefined) ?? dir, type: 'app' };
  }
  const inside = file.slice(pkg.dir.length + 1);
  const [first] = inside.split('/');
  if (pkg.kind === 'domain') {
    if (isEntryPoint(first) && inside.includes('/')) {
      const layerDir = `${pkg.dir}/${first}`;
      const moduleDir = barrelDir(files, dir, layerDir) ?? layerDir;
      return {
        dir: moduleDir,
        type: first,
        package: pkg,
        domain: pkg.shortName,
        entryPoint: first,
      };
    }
    return { dir: pkg.dir, type: 'main', package: pkg, domain: pkg.shortName };
  }
  if (pkg.kind === 'lib') {
    return { dir: barrelDir(files, dir, pkg.dir) ?? pkg.dir, type: 'lib', package: pkg };
  }
  return { dir: barrelDir(files, dir, pkg.dir) ?? pkg.dir, type: 'app', package: pkg };
}

/** The nearest folder from `dir` up to `stopAt` (inclusive) holding an `index.ts`. */
function barrelDir(
  files: WorkspaceFiles,
  dir: string,
  stopAt: string | undefined,
): string | undefined {
  let current = dir;
  for (;;) {
    if (sourceExists(files, `${current}/index.ts`)) return current;
    if (current === stopAt || current === '.' || current === '' || !current.includes('/')) {
      return current === stopAt && stopAt !== undefined ? stopAt : undefined;
    }
    current = posix.dirname(current);
  }
}

/**
 * Whether a source exists. A ts-morph project decides for the sources it loaded or holds: a move
 * changes them there, and the tree sees it only once the project is committed.
 */
function sourceExists(files: WorkspaceFiles, path: string): boolean {
  if ('project' in files) {
    const { project, snapshot } = files as TsWorkspace;
    if (project.getSourceFile('/' + path)) return true;
    if (snapshot.has(path)) return false;
  }
  return files.tree.exists(path);
}

/**
 * The import specifier Sheriff expects from one file to another: a relative file path within one
 * module, the target module's folder (its barrel) between modules of one package, and the entry
 * point (`<scope><package>/<layer>`) between packages; in a publishable package, between two of its
 * layers too (see below).
 */
export function importSpecifier(files: WorkspaceFiles, fromPath: string, toPath: string): string {
  const from = cleanPath(fromPath);
  const to = cleanPath(toPath);
  const fromModule = moduleOf(files, from);
  const toModule = moduleOf(files, to);
  const samePackage =
    fromModule.package && toModule.package && fromModule.package.dir === toModule.package.dir;
  if (samePackage || (!fromModule.package && !toModule.package)) {
    if (fromModule.dir === toModule.dir) return relativeFile(from, to);
    if (!toModule.package) return relativeFile(from, to);
    // ng-packagr compiles each layer of a publishable package with its own rootDir, so between two
    // of its layers only the entry point works.
    if (
      toModule.package.publishable &&
      toModule.package.kind === 'domain' &&
      (fromModule.entryPoint ?? fromModule.type) !== (toModule.entryPoint ?? toModule.type)
    ) {
      return entryPointSpecifier(files.tree, toModule, to);
    }
    return relativeDir(from, toModule.dir);
  }
  if (!toModule.package) return relativeFile(from, to);
  return entryPointSpecifier(files.tree, toModule, to);
}

/** The public import of a module in another package. */
export function entryPointSpecifier(tree: Tree, toModule: ModuleInfo, toPath: string): string {
  const pkg = toModule.package!;
  if (toModule.type === 'main') return pkg.name;
  if (toModule.entryPoint) {
    // A feature sub-module that is a secondary entry point of its own (publishable packages).
    const inside = toModule.dir.slice(pkg.dir.length + 1);
    if (inside !== toModule.entryPoint && tree.exists(`${toModule.dir}/ng-package.json`)) {
      return `${pkg.name}/${inside}`;
    }
    return `${pkg.name}/${toModule.entryPoint}`;
  }
  // A library: the export whose target folder holds the file, else the main entry.
  const manifest = readJsonIfExists<PackageJson>(tree, `${pkg.dir}/package.json`);
  const inside = cleanPath(toPath).slice(pkg.dir.length + 1);
  let best: { key: string; dir: string } | undefined;
  for (const [key, value] of Object.entries(manifest?.exports ?? {})) {
    const target =
      typeof value === 'string' ? value : (value.default ?? value.import ?? value.types);
    if (!target || key === '.' || key.includes('*')) continue;
    const targetDir = posix.dirname(target.replace(/^\.\//, ''));
    if (inside.startsWith(targetDir + '/') && (!best || targetDir.length > best.dir.length)) {
      best = { key, dir: targetDir };
    }
  }
  return best ? `${pkg.name}/${best.key.replace(/^\.\//, '')}` : pkg.name;
}

/**
 * From another package, the barrel of a sub-module below a domain's layer
 * (`<scope><package>/<layer>/<folder>`), for a name its layer's barrel does not export; `undefined`
 * when the file is not in such a sub-module or the import stays inside its package.
 */
export function subModuleSpecifier(
  files: WorkspaceFiles,
  fromPath: string,
  toPath: string,
): string | undefined {
  const fromModule = moduleOf(files, cleanPath(fromPath));
  const toModule = moduleOf(files, cleanPath(toPath));
  const pkg = toModule.package;
  if (!pkg || pkg.kind !== 'domain' || !toModule.entryPoint) return undefined;
  if (fromModule.package?.dir === pkg.dir) return undefined;
  const inside = toModule.dir.slice(pkg.dir.length + 1);
  return inside === toModule.entryPoint ? undefined : `${pkg.name}/${inside}`;
}

/** The relative specifier of a file from another (`./x`, `../y`, a folder for its `index.ts`). */
export function relativeFile(from: string, to: string): string {
  let rel = posix.relative(posix.dirname(from), to).replace(SOURCE_EXT, '');
  if (rel.endsWith('/index')) rel = rel.slice(0, -'/index'.length);
  if (rel === 'index') rel = '.';
  return rel.startsWith('.') ? rel : `./${rel}`;
}

function relativeDir(from: string, toDir: string): string {
  const rel = posix.relative(posix.dirname(from), toDir);
  if (rel === '') return '.';
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/** A ts-morph project over the workspace's sources, read from the tree. */
export interface TsWorkspace extends WorkspaceFiles {
  readonly project: Project;
  /** Every source path (clean) and its text as loaded, to diff against after editing. */
  readonly snapshot: ReadonlyMap<string, string>;
}

/**
 * Loads every TypeScript source of the apps, packages and libraries into an in-memory ts-morph
 * project, with the root tsconfig's `paths` so imports between packages resolve.
 */
export function loadTsWorkspace(files: WorkspaceFiles): TsWorkspace {
  const rootTsconfig = readJsonIfExists<{ compilerOptions?: { paths?: Record<string, string[]> } }>(
    files.tree,
    'tsconfig.json',
  );
  const paths: Record<string, string[]> = {};
  for (const [key, targets] of Object.entries(rootTsconfig?.compilerOptions?.paths ?? {})) {
    paths[key] = targets.map((t) => '/' + cleanPath(t.replace(/^\.\//, '')));
  }
  const project = new Project({
    useInMemoryFileSystem: true,
    skipAddingFilesFromTsConfig: true,
    manipulationSettings: { quoteKind: QuoteKind.Single },
    compilerOptions: {
      baseUrl: '/',
      paths,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
      allowImportingTsExtensions: true,
      strict: false,
      skipLibCheck: true,
      noLib: true,
      experimentalDecorators: true,
    },
  });
  const snapshot = new Map<string, string>();
  // The three folders, and every workspace package outside them (a `legacy/*` folder in
  // `pnpm-workspace.yaml`), so a move repoints the imports there too.
  const roots = [files.ws.apps, files.ws.packages, files.ws.libs];
  for (const pkg of files.packages) {
    if (!roots.some((root) => pkg.dir === normalizeFolder(root) || isInFolder(pkg.dir, root))) {
      roots.push(pkg.dir);
    }
  }
  for (const root of roots) {
    visitSources(files.tree, root, (path) => {
      const clean = cleanPath(path);
      const text = files.tree.readText(path);
      snapshot.set(clean, text);
      project.createSourceFile('/' + clean, text, { overwrite: true });
    });
  }
  return { ...files, project, snapshot };
}

/** Folders never searched for sources: installs (pnpm links loop back into the workspace) and builds. */
const SKIPPED_DIRS = new Set(['node_modules', 'dist']);

/** Calls `visit` for each TypeScript source under `dir`, without descending into `SKIPPED_DIRS`. */
function visitSources(tree: Tree, dir: string, visit: (path: string) => void): void {
  const entry = tree.getDir(dir);
  for (const file of entry.subfiles) {
    const path = `${entry.path}/${file}`;
    if (isSourceFile(path)) visit(path);
  }
  for (const sub of entry.subdirs) {
    if (!SKIPPED_DIRS.has(sub)) visitSources(tree, `${entry.path}/${sub}`, visit);
  }
}

/**
 * The file an import or re-export resolves to, if it is a workspace source. Resolves by hand when the
 * program's cache does not (a file changed under it), so an edited barrel still resolves.
 */
export function resolvedWorkspaceFile(
  decl: ImportDeclaration | ExportDeclaration,
): SourceFile | undefined {
  const specifier = decl.getModuleSpecifierValue();
  if (specifier === undefined) return undefined;
  let target = decl.getModuleSpecifierSourceFile();
  if (!target) {
    const file = decl.getSourceFile();
    const project = file.getProject();
    const resolved = ts.resolveModuleName(
      specifier,
      file.getFilePath(),
      project.getCompilerOptions(),
      project.getModuleResolutionHost(),
    ).resolvedModule;
    if (resolved && !resolved.isExternalLibraryImport)
      target = project.getSourceFile(resolved.resolvedFileName);
  }
  if (!target) return undefined;
  const path = cleanPath(target.getFilePath());
  return isSourceFile(path) ? target : undefined;
}

/** The file that declares what a named import names, following `export *` through barrels. */
export function declarationFileOf(spec: ImportSpecifier): SourceFile | undefined {
  return resolveNamedImport(spec)?.file;
}

/** Where a named import's declaration lives, and whether it is a type (an interface or type alias). */
export function resolveNamedImport(
  spec: ImportSpecifier | ExportSpecifier,
): { file: SourceFile; typeOnly: boolean } | undefined {
  const symbol = spec.getNameNode().getSymbol();
  const aliased = symbol?.getAliasedSymbol() ?? symbol;
  const decls = aliased?.getDeclarations() ?? [];
  const file = decls[0]?.getSourceFile();
  if (!file) return undefined;
  const path = cleanPath(file.getFilePath());
  if (!isSourceFile(path)) return undefined;
  const typeOnly = decls.every(
    (d) => Node.isInterfaceDeclaration(d) || Node.isTypeAliasDeclaration(d),
  );
  return { file, typeOnly };
}

/** The quote the file's imports mostly use (single when it has none). */
export function importQuote(file: SourceFile): string {
  let single = 0;
  let double = 0;
  for (const decl of file.getImportDeclarations()) {
    if (decl.getModuleSpecifier().getQuoteKind() === QuoteKind.Double) double++;
    else single++;
  }
  return double > single ? '"' : "'";
}

/** Each name a barrel exports and the file that declares it. */
export function barrelExports(barrel: SourceFile): Map<string, SourceFile> {
  const result = new Map<string, SourceFile>();
  for (const [name, decls] of barrel.getExportedDeclarations()) {
    const file = decls[0]?.getSourceFile();
    if (file) result.set(name, file);
  }
  return result;
}

/**
 * The file an import specifier names from a given file (`fromPath` may be a path the file no
 * longer has, for a moved file's old place), or `undefined` when it is external or unresolvable.
 */
export function resolveImport(
  tsws: TsWorkspace,
  fromPath: string,
  specifier: string,
): string | undefined {
  const host = tsws.project.getModuleResolutionHost();
  const resolved = ts.resolveModuleName(
    specifier,
    '/' + cleanPath(fromPath),
    tsws.project.getCompilerOptions(),
    host,
  ).resolvedModule;
  if (!resolved || resolved.isExternalLibraryImport) return undefined;
  const path = cleanPath(resolved.resolvedFileName);
  return isSourceFile(path) ? path : undefined;
}

interface ImportGroup {
  typeOnly: boolean;
  defaultImport?: string;
  namespaceImport?: string;
  named: { name: string; alias?: string; type: boolean }[];
}

export interface ImportRewrite {
  readonly file: string;
  readonly before: string;
  readonly after: string;
}

/**
 * Rewrites a file's imports of workspace sources to the specifiers Sheriff expects, resolving each
 * named import to the file that declares it: one import whose names now live in two modules
 * becomes two, keeping each name's `type` modifier and the file's quote style. A name only goes
 * through a barrel or entry point that exports it; otherwise it keeps the import it had. Imports it
 * cannot resolve are left alone. Returns what changed.
 */
export interface NormalizeOptions {
  /** Where a name that no longer resolves through its old barrel now lives (a moved symbol). */
  readonly movedSymbols?: ReadonlyMap<string, SourceFile>;
  /**
   * Only these import declarations and dynamic `import()` calls (the ones a move touched); every one
   * when absent. A dynamic import named here is rewritten even when it isn't relative (a path alias).
   */
  readonly only?: ReadonlySet<Node>;
  /** Re-exports to rewrite when `only` is absent (a moved file's re-exports of other moved files). */
  readonly reexports?: ReadonlySet<Node>;
}

/**
 * Whether the schematics rewrite a file's imports at all: not inside a package that has no layers
 * yet (one still being converted, such as a legacy engine), whose insides they do not understand.
 */
export function isConverted(files: WorkspaceFiles, path: string): boolean {
  const module = moduleOf(files, cleanPath(path));
  if (module.type !== 'main') return true;
  return cleanPath(path) === `${module.dir}/index.ts`;
}

export function normalizeImports(
  tsws: TsWorkspace,
  file: SourceFile,
  options: NormalizeOptions = {},
): ImportRewrite[] {
  const changes: ImportRewrite[] = [];
  const fromPath = cleanPath(file.getFilePath());
  const quote = importQuote(file);
  const exportsAt = specifierExports(tsws, fromPath);
  // A barrel exports only what it lists (a pre-Sheriff app deep-imports the rest), so a specifier
  // is only used when the module it names exports the name, from the same declaration. One that
  // resolves to no workspace source cannot be checked and is used as it is.
  const provides = (specifier: string, name: string, declFile: SourceFile | undefined) => {
    const exported = exportsAt(specifier);
    if (!exported) return true;
    const file = exported.names.get(name);
    return file !== undefined && (!declFile || file === declFile);
  };
  // For a namespace or dynamic import: every name the file exports.
  const covers = (specifier: string, target: SourceFile) => {
    const exported = exportsAt(specifier);
    if (!exported || exported.file === target) return true;
    for (const [name, file] of barrelExports(target)) {
      if (exported.names.get(name) !== file) return false;
    }
    return true;
  };
  // A barrel that loads this file (re-exports it, or imports something that does, at any depth):
  // importing a value through it is a cycle, and a class extending one is `undefined` when the module
  // first loads. The file's own module barrel and its ancestors' often do.
  let loaders: Set<SourceFile> | undefined;
  const loopsBack = (specifier: string, declFile: SourceFile | undefined) => {
    const module = exportsAt(specifier)?.file;
    if (module === undefined || module === declFile) return false;
    loaders ??= loadersOf(file);
    return module === file || loaders.has(module);
  };
  // A specifier naming one file: relative, except into another package (or from outside any), where
  // a relative path crosses the package's boundary; there the package's alias and the file's path in
  // it, when that resolves to the file.
  const fromPackage = moduleOf(tsws, fromPath).package;
  const fileSpecifier = (path: string): string => {
    const pkg = moduleOf(tsws, path).package;
    if (pkg && pkg.dir !== fromPackage?.dir) {
      let inside = path.slice(pkg.dir.length + 1).replace(SOURCE_EXT, '');
      if (inside === 'index') inside = '';
      if (inside.endsWith('/index')) inside = inside.slice(0, -'/index'.length);
      const alias = inside ? `${pkg.name}/${inside}` : pkg.name;
      if (resolveImport(tsws, fromPath, alias) === path) return alias;
    }
    return relativeFile(fromPath, path);
  };
  // An import's own specifier, kept: a relative one that crosses into another package names the
  // same file through the package's alias instead.
  const kept = (specifier: string): string => {
    if (!specifier.startsWith('.')) return specifier;
    const path = resolveImport(tsws, fromPath, specifier);
    if (!path || moduleOf(tsws, path).package?.dir === fromPackage?.dir) return specifier;
    return fileSpecifier(path);
  };
  // The specifier for a name declared in `declFile`: the one Sheriff expects if it exports the name
  // and loads no cycle, else a sub-module's barrel in another package, else `fallback`.
  const specifierFor = (
    name: string,
    declFile: SourceFile | undefined,
    target: SourceFile,
    typeOnly: boolean,
    fallback: string,
  ): string => {
    const declPath = cleanPath((declFile ?? target).getFilePath());
    const candidates = [
      importSpecifier(tsws, fromPath, declPath),
      subModuleSpecifier(tsws, fromPath, declPath),
    ];
    for (const candidate of candidates) {
      if (candidate === undefined || !provides(candidate, name, declFile)) continue;
      if (!typeOnly && loopsBack(candidate, declFile)) continue;
      return candidate;
    }
    return fallback;
  };
  for (const decl of file.getImportDeclarations()) {
    if (options.only && !options.only.has(decl)) continue;
    const target = resolvedWorkspaceFile(decl);
    if (!target) continue;
    const current = decl.getModuleSpecifierValue();
    const groups = new Map<string, ImportGroup>();
    const group = (specifier: string): ImportGroup => {
      let g = groups.get(specifier);
      if (!g) {
        g = { typeOnly: decl.isTypeOnly(), named: [] };
        groups.set(specifier, g);
      }
      return g;
    };
    const defaultImport = decl.getDefaultImport()?.getText();
    const namespaceImport = decl.getNamespaceImport()?.getText();
    const moduleSpecifier = importSpecifier(tsws, fromPath, cleanPath(target.getFilePath()));
    if (defaultImport) {
      const declFile = barrelExports(target).get('default');
      const ok =
        moduleSpecifier === current ||
        (provides(moduleSpecifier, 'default', declFile) && !loopsBack(moduleSpecifier, declFile));
      group(ok ? moduleSpecifier : kept(current)).defaultImport = defaultImport;
    }
    if (namespaceImport) {
      const ok =
        moduleSpecifier === current ||
        (covers(moduleSpecifier, target) && !loopsBack(moduleSpecifier, target));
      group(ok ? moduleSpecifier : kept(current)).namespaceImport = namespaceImport;
    }
    for (const spec of decl.getNamedImports()) {
      const name = spec.getName();
      const resolved = resolveNamedImport(spec);
      const declFile = resolved?.file ?? options.movedSymbols?.get(name);
      const type = spec.isTypeOnly() || (resolved?.typeOnly ?? false);
      // Nowhere better: the import keeps its path, or names the declaring file if the path lost the
      // name (a moved symbol its old barrel no longer exports) or loads a cycle; never a relative
      // path into another package.
      const keep =
        !declFile ||
        (provides(current, name, declFile) &&
          (type || decl.isTypeOnly() || !loopsBack(current, declFile)))
          ? kept(current)
          : fileSpecifier(cleanPath(declFile.getFilePath()));
      const specifier = specifierFor(name, declFile, target, type || decl.isTypeOnly(), keep);
      group(specifier).named.push({ name, alias: spec.getAliasNode()?.getText(), type });
    }
    if (groups.size === 0) {
      // A side-effect import: only its specifier can change, to a module that still loads it.
      if (moduleSpecifier === current) continue;
      const loaded = exportsAt(moduleSpecifier)?.file;
      if (loaded && !reexports(loaded, target)) continue;
      const before = decl.getText();
      decl.setModuleSpecifier(moduleSpecifier);
      changes.push({ file: fromPath, before, after: decl.getText() });
      continue;
    }
    const before = decl.getText();
    const statements = [...groups.entries()].map(([specifier, g]) => render(g, specifier, quote));
    const after = statements.join('\n');
    if (groups.size === 1 && groups.has(current) && squash(before) === squash(after)) continue;
    decl.replaceWithText(after);
    changes.push({ file: fromPath, before, after });
  }
  // Re-exports (`export { X } from 'cart-data'`) the move touched: like imports, all of a statement
  // or none of it.
  for (const decl of file.getExportDeclarations()) {
    if (!(options.only ?? options.reexports)?.has(decl)) continue;
    const target = resolvedWorkspaceFile(decl);
    if (!target) continue;
    const current = decl.getModuleSpecifierValue()!;
    const targetPath = cleanPath(target.getFilePath());
    const named = decl.getNamedExports();
    const candidates = [
      importSpecifier(tsws, fromPath, targetPath),
      subModuleSpecifier(tsws, fromPath, targetPath),
    ].filter((c): c is string => c !== undefined && c !== current);
    const fits = (candidate: string) => {
      if (named.length === 0) return covers(candidate, target) && !loopsBack(candidate, target);
      return named.every((spec) => {
        const resolved = resolveNamedImport(spec);
        const typeOnly = decl.isTypeOnly() || spec.isTypeOnly() || (resolved?.typeOnly ?? false);
        return (
          provides(candidate, spec.getName(), resolved?.file) &&
          (typeOnly || !loopsBack(candidate, resolved?.file))
        );
      });
    };
    const specifier = candidates.find(fits);
    if (!specifier) continue;
    const before = decl.getText();
    decl.setModuleSpecifier(specifier);
    changes.push({ file: fromPath, before, after: decl.getText() });
  }
  // Dynamic imports (`loadComponent: () => import('../feature/cart-page')`): only the specifier.
  for (const call of file.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    if (call.getExpression().getKind() !== SyntaxKind.ImportKeyword) continue;
    const arg = call.getArguments()[0];
    if (!arg || !Node.isStringLiteral(arg)) continue;
    if (options.only && !options.only.has(call)) continue;
    const current = arg.getLiteralText();
    if (!current.startsWith('.') && !options.only) continue;
    const resolved = resolveImport(tsws, fromPath, current);
    if (!resolved) continue;
    const target = tsws.project.getSourceFile('/' + resolved);
    // Lazy, so a barrel that loads this file is no cycle at load time.
    const specifier = [
      importSpecifier(tsws, fromPath, resolved),
      subModuleSpecifier(tsws, fromPath, resolved),
    ].find((c) => c !== undefined && (!target || covers(c, target)));
    if (specifier === undefined || specifier === current) continue;
    const before = call.getText();
    arg.setLiteralValue(specifier);
    changes.push({ file: fromPath, before, after: call.getText() });
  }
  return changes;
}

/**
 * From one file: the workspace source a specifier resolves to and what it exports (each name and
 * the file that declares it), or `undefined` when it resolves to none. Cached per specifier.
 */
function specifierExports(
  tsws: TsWorkspace,
  fromPath: string,
): (specifier: string) => { file: SourceFile; names: Map<string, SourceFile> } | undefined {
  const cache = new Map<string, { file: SourceFile; names: Map<string, SourceFile> } | undefined>();
  return (specifier) => {
    if (!cache.has(specifier)) {
      const path = resolveImport(tsws, fromPath, specifier);
      const file = path ? tsws.project.getSourceFile('/' + path) : undefined;
      cache.set(specifier, file && { file, names: barrelExports(file) });
    }
    return cache.get(specifier);
  };
}

/** Every workspace source whose loading loads `file` at run time, directly or through others. */
function loadersOf(file: SourceFile): Set<SourceFile> {
  const loaders = new Set<SourceFile>();
  const queue = [file];
  while (queue.length > 0) {
    const current = queue.pop()!;
    for (const ref of current.getReferencingSourceFiles()) {
      if (loaders.has(ref) || !loadsAtRunTime(ref, current)) continue;
      loaders.add(ref);
      queue.push(ref);
    }
  }
  return loaders;
}

/** Whether a file imports or re-exports another other than only as types (which are erased). */
function loadsAtRunTime(from: SourceFile, to: SourceFile): boolean {
  for (const decl of from.getImportDeclarations()) {
    if (decl.isTypeOnly()) continue;
    const named = decl.getNamedImports();
    const onlyTypes =
      named.length > 0 &&
      named.every((n) => n.isTypeOnly()) &&
      !decl.getDefaultImport() &&
      !decl.getNamespaceImport();
    if (!onlyTypes && resolvedWorkspaceFile(decl) === to) return true;
  }
  return from
    .getExportDeclarations()
    .some((decl) => !decl.isTypeOnly() && resolvedWorkspaceFile(decl) === to);
}

/** Whether loading a module loads a file: it is the file, or re-exports from it (through barrels). */
function reexports(module: SourceFile, file: SourceFile, seen = new Set<SourceFile>()): boolean {
  if (module === file) return true;
  if (seen.has(module)) return false;
  seen.add(module);
  return module.getExportDeclarations().some((e) => {
    const next = resolvedWorkspaceFile(e);
    return next !== undefined && reexports(next, file, seen);
  });
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/,\s*}/g, ' }').trim();
}

function render(g: ImportGroup, specifier: string, quote: string): string {
  const q = quote;
  const parts: string[] = [];
  if (g.defaultImport) parts.push(g.defaultImport);
  if (g.namespaceImport) parts.push(`* as ${g.namespaceImport}`);
  if (g.named.length > 0) {
    const allType =
      !g.typeOnly && g.named.every((n) => n.type) && !g.defaultImport && !g.namespaceImport;
    const names = g.named.map((n) => {
      const typeMod = n.type && !allType && !g.typeOnly ? 'type ' : '';
      return `${typeMod}${n.name}${n.alias ? ` as ${n.alias}` : ''}`;
    });
    parts.push(`{ ${names.join(', ')} }`);
    if (allType) g = { ...g, typeOnly: true };
  }
  return `import ${g.typeOnly ? 'type ' : ''}${parts.join(', ')} from ${q}${specifier}${q};`;
}

export interface BoundaryViolation {
  readonly file: string;
  readonly specifier: string;
  readonly from: string;
  readonly to: string;
  readonly message: string;
}

/**
 * Checks a file's imports of workspace sources against the layer and domain rules, the way Sheriff
 * will once the files are on disk, and lists what it would reject.
 */
export function checkBoundaries(
  tsws: TsWorkspace,
  rules: DomainRules,
  file: SourceFile,
): BoundaryViolation[] {
  const violations: BoundaryViolation[] = [];
  const fromPath = cleanPath(file.getFilePath());
  const from = moduleOf(tsws, fromPath);
  const fromSpec = fromPath.endsWith('.spec.ts');
  for (const decl of file.getImportDeclarations()) {
    const target = resolvedWorkspaceFile(decl);
    if (!target) continue;
    const to = moduleOf(tsws, cleanPath(target.getFilePath()));
    const specifier = decl.getModuleSpecifierValue();
    const tag = (m: ModuleInfo) =>
      m.domain ? `domain:${m.domain} type:${m.type}` : `type:${m.type}`;
    if (!layerMayImport(from.type, to.type, fromSpec)) {
      violations.push({
        file: fromPath,
        specifier,
        from: tag(from),
        to: tag(to),
        message: `${fromPath}: '${specifier}' (${tag(from)} → ${tag(to)}) breaks the layer rule: ${from.type} may not import ${to.type}.`,
      });
      continue;
    }
    if (from.domain && to.domain && !domainMayUse(rules, from.domain, to.domain)) {
      violations.push({
        file: fromPath,
        specifier,
        from: tag(from),
        to: tag(to),
        message: `${fromPath}: '${specifier}' (${tag(from)} → ${tag(to)}) breaks the domain rule: ${from.domain} does not use ${to.domain}.`,
      });
    } else if (from.type === 'lib' && to.domain) {
      violations.push({
        file: fromPath,
        specifier,
        from: tag(from),
        to: tag(to),
        message: `${fromPath}: '${specifier}' breaks the domain rule: a simple library never imports a domain package.`,
      });
    }
  }
  return violations;
}

/** Writes the project's changes back to the tree: new, changed and removed files. */
export function commitTsWorkspace(tsws: TsWorkspace): {
  changed: string[];
  created: string[];
  deleted: string[];
} {
  const changed: string[] = [];
  const created: string[] = [];
  const deleted: string[] = [];
  const present = new Set<string>();
  for (const sf of tsws.project.getSourceFiles()) {
    const path = cleanPath(sf.getFilePath());
    present.add(path);
    const text = sf.getFullText();
    const before = tsws.snapshot.get(path);
    if (before === undefined) {
      if (tsws.tree.exists(path)) tsws.tree.overwrite(path, text);
      else tsws.tree.create(path, text);
      created.push(path);
    } else if (before !== text) {
      tsws.tree.overwrite(path, text);
      changed.push(path);
    }
  }
  for (const path of tsws.snapshot.keys()) {
    if (!present.has(path) && tsws.tree.exists(path)) {
      tsws.tree.delete(path);
      deleted.push(path);
    }
  }
  return { changed, created, deleted };
}
