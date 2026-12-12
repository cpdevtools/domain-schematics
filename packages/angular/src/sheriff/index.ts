/**
 * Helpers for a workspace's `sheriff.config.ts`: the modules and rules of the domain package
 * structure, from the domains, feature sub-modules and shared domains it declares. Which domain
 * uses which is read from the domains' `package.json` dependencies.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Tags = readonly string[];
type RuleFn = (context: {
  from: string;
  to: string;
  toTags: string[];
  fromFilePath: string;
  fromModulePath: string;
}) => boolean;

/** The five layers, in dependency order. */
export const LAYERS = ['provide', 'feature', 'ui', 'data', 'model'] as const;

/**
 * Module entries for every domain and each of its entry points: `packages/<d>` is
 * `domain:<d>` + `type:main`, `packages/<d>/<layer>` is `domain:<d>` + `type:<layer>`. A folder
 * below a layer with an `index.ts` of its own is a module too (Sheriff makes one of every such
 * folder); it gets its layer's tags, down to `depth` folders below the layer, so the domain and
 * layer rules still apply to it.
 */
export function domainModules(
  domains: Readonly<Record<string, readonly string[]>>,
  packagesDir = 'packages',
  depth = 10,
): Record<string, string[]> {
  const modules: Record<string, string[]> = {};
  for (const [domain, entryPoints] of Object.entries(domains)) {
    modules[`${packagesDir}/${domain}`] = [`domain:${domain}`, 'type:main'];
    for (const entryPoint of entryPoints) {
      const tags = [`domain:${domain}`, `type:${entryPoint}`];
      modules[`${packagesDir}/${domain}/${entryPoint}`] = tags;
      // Sheriff's placeholders each match one folder, so one entry per depth; their names take
      // letters, `-` and `_` only (`<sub-a>`, `<sub-b>`, ...).
      let below = '';
      for (let level = 0; level < depth; level++) {
        below += `/<sub-${subFolderLetters(level)}>`;
        modules[`${packagesDir}/${domain}/${entryPoint}${below}`] = [...tags];
      }
    }
  }
  return modules;
}

/** `a`..`z`, then `aa`, `ab`, ...: a placeholder name for a depth. */
function subFolderLetters(level: number): string {
  let name = '';
  let n = level;
  do {
    name = String.fromCharCode(97 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
}

/**
 * Module entries for `feature` sub-modules: smart components loaded on their own, each a module
 * with the layer's tags, so importing one does not bring in the rest of the layer.
 */
export function featureSubModules(
  featureModules: Readonly<Record<string, readonly string[]>>,
  packagesDir = 'packages',
): Record<string, string[]> {
  const modules: Record<string, string[]> = {};
  for (const [domain, names] of Object.entries(featureModules)) {
    for (const name of names) {
      modules[`${packagesDir}/${domain}/feature/${name}`] = [`domain:${domain}`, 'type:feature'];
    }
  }
  return modules;
}

/** Whether a file is a spec. */
export const isSpec = (path: string): boolean => path.endsWith('.spec.ts');

/** A domain's `testing` entry point (test doubles) is for spec files only. */
export const testingInSpecs: RuleFn = ({ to, fromFilePath }) =>
  to === 'type:testing' && isSpec(fromFilePath);

/**
 * Each domain and the domains it depends on, from the `dependencies` and `peerDependencies` of
 * `<root>/<packagesDir>/<domain>/package.json`. Thrown when they depend on each other in a cycle.
 */
export function domainDependencies(
  root: string,
  packagesDir: string,
  domains: readonly string[],
): ReadonlyMap<string, ReadonlySet<string>> {
  const manifests = new Map<string, PackageManifest>();
  for (const domain of domains) {
    const path = join(root, packagesDir, domain, 'package.json');
    manifests.set(
      domain,
      existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as PackageManifest) : {},
    );
  }
  const domainOfPackage = new Map<string, string>();
  for (const [domain, manifest] of manifests) {
    if (manifest.name) domainOfPackage.set(manifest.name, domain);
  }
  const graph = new Map<string, Set<string>>();
  for (const [domain, manifest] of manifests) {
    const names = [
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
    ];
    const used = new Set<string>();
    for (const name of names) {
      const target = domainOfPackage.get(name);
      if (target && target !== domain) used.add(target);
    }
    graph.set(domain, used);
  }
  const cycle = findCycle(graph);
  if (cycle) {
    throw new Error(
      `The domains depend on each other in a cycle: ${cycle.join(' → ')}. ` +
        `Remove one of these dependencies from its package.json: the lower domain declares a ` +
        `slot and the higher one fills it.`,
    );
  }
  return graph;
}

interface PackageManifest {
  name?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/** A cycle in the graph, as the path that closes it (`a → b → a`), or `undefined`. */
function findCycle(graph: ReadonlyMap<string, ReadonlySet<string>>): string[] | undefined {
  const done = new Set<string>();
  const path: string[] = [];
  const visit = (node: string): string[] | undefined => {
    const at = path.indexOf(node);
    if (at !== -1) return [...path.slice(at), node];
    if (done.has(node)) return undefined;
    path.push(node);
    for (const next of graph.get(node) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    done.add(node);
    return undefined;
  };
  for (const node of graph.keys()) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return undefined;
}

/**
 * The workspace root of a module of `domain`: its path up to `/<packagesDir>/<domain>`. Sheriff
 * gives rules absolute paths, so the rule finds the `package.json` files wherever ESLint runs.
 */
function rootOf(modulePath: string, packagesDir: string, domain: string): string {
  const path = modulePath.replace(/\\/g, '/');
  const marker = `/${packagesDir}/${domain}`;
  for (let at = path.lastIndexOf(marker); at !== -1; at = path.lastIndexOf(marker, at - 1)) {
    const end = at + marker.length;
    if (end === path.length || path[end] === '/') return path.slice(0, at);
  }
  throw new Error(`${modulePath} is not inside ${packagesDir}/${domain}.`);
}

/**
 * The domain rule for one domain: it may import itself, simple libraries, and the domains its
 * `package.json` depends on, except that a shared domain may depend on shared domains only.
 * `dependenciesOf` gives the domain dependencies of the workspace a module is in.
 */
export function domainRule(
  domain: string,
  shared: readonly string[],
  dependenciesOf: (fromModulePath: string) => ReadonlyMap<string, ReadonlySet<string>>,
): RuleFn {
  const isShared = shared.includes(domain);
  return ({ to, fromModulePath }) => {
    if (to === 'type:lib') return true;
    if (!to.startsWith('domain:')) return false;
    const target = to.slice('domain:'.length);
    if (target === domain) return true;
    if (isShared && !shared.includes(target)) return false;
    return dependenciesOf(fromModulePath).get(domain)?.has(target) ?? false;
  };
}

/**
 * `domainRule` for every domain, keyed `domain:<d>`. Which domain uses which is read from the
 * domains' `package.json` files under `packagesDir` (the same folder `domainModules` takes), once
 * per workspace; a cycle between them fails the check.
 */
export function domainRules(
  domains: Readonly<Record<string, readonly string[]>>,
  shared: readonly string[],
  packagesDir = 'packages',
): Record<string, RuleFn> {
  if (typeof packagesDir !== 'string') {
    throw new Error(
      "domainRules takes the packages folder, not a `uses` table: the domains' package.json " +
        'dependencies say which domain uses which. Run `ng update @cpdevtools/angular-schematics` ' +
        'to change sheriff.config.ts.',
    );
  }
  const dir = packagesDir.replace(/^\.\//, '').replace(/\/+$/, '');
  const names = Object.keys(domains);
  const byRoot = new Map<string, ReadonlyMap<string, ReadonlySet<string>>>();
  const rules: Record<string, RuleFn> = {};
  for (const domain of names) {
    rules[`domain:${domain}`] = domainRule(domain, shared, (fromModulePath) => {
      const root = rootOf(fromModulePath, dir, domain);
      let graph = byRoot.get(root);
      if (!graph) {
        graph = domainDependencies(root, dir, names);
        byRoot.set(root, graph);
      }
      return graph;
    });
  }
  return rules;
}

/**
 * The layer rule: `provide` wires up `feature`; `feature` reaches `ui` and `data`; both reach
 * `model`; everything may use simple libraries; `testing` only from specs. `extra` tags are added
 * to every layer's list (an engine package during a migration).
 */
export function layerRules(extra: Tags = []): Record<string, (string | RuleFn)[]> {
  const e = [...extra];
  return {
    'type:main': [],
    'type:provide': [
      'type:feature',
      'type:ui',
      'type:data',
      'type:model',
      'type:lib',
      testingInSpecs,
      ...e,
    ],
    'type:feature': [
      'type:feature',
      'type:ui',
      'type:data',
      'type:model',
      'type:lib',
      testingInSpecs,
      ...e,
    ],
    'type:ui': ['type:ui', 'type:model', 'type:lib', testingInSpecs, ...e],
    'type:data': ['type:data', 'type:model', 'type:lib', testingInSpecs, ...e],
    'type:model': ['type:model', 'type:lib', testingInSpecs, ...e],
    'type:testing': ['type:testing', 'type:data', 'type:model', 'type:lib'],
    'type:lib': ['type:lib'],
  };
}

/** The app's own files (Sheriff's root module): anything, but `testing` outside specs. */
export const rootRule: RuleFn = ({ toTags, fromFilePath }) =>
  !toTags.includes('type:testing') || isSpec(fromFilePath);
