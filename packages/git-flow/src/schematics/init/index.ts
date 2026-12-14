import {
  chain,
  SchematicsException,
  type Rule,
  type SchematicContext,
  type Tree,
} from '@angular-devkit/schematics';
import {
  commandName,
  ensureLines,
  formatFiles,
  generateFiles,
  readJsonIfExists,
  updateJson,
} from '@cpdevtools/schematics-kit';
import { join } from 'node:path';
import { isSeq, parseDocument, Scalar, stringify } from 'yaml';
import { repoTarget } from '../../repo';
import {
  ACTIONS,
  GITIGNORE_LINES,
  NPM_DEV_DEPENDENCIES,
  PACKAGE_MANAGER,
  PRETTIERIGNORE_LINES,
  RELEASE_AGE_EXCLUDE,
  ROOT_SCRIPTS,
  ROOT_WIREIT,
  SYNCPACK_13_COMMANDS,
  SYNCPACK_SCHEMA,
} from './root';
import { isAtLeast, isOlder, raiseDepsFile, raiseOlder } from './raise';

/** A workflow step, as it goes into the workflow: `{ name, uses, with }` or `{ name, run }`. */
export type WorkflowStep = Record<string, unknown>;

export interface InitOptions {
  /** The GitHub repo's name. Default: the root package.json's repository, its name, the folder. */
  repo?: string;
  /** The GitHub owner: a user or an organization. Default: the root package.json's repository. */
  owner?: string;
  /** The npm scope of the repo's packages. Default: `@<owner>`, lower-cased. */
  scope?: string;
  /** The registries `.publish/registries.yml` lists, comma-separated: see {@link REGISTRIES}. */
  registries?: string;
  /** The first version, in `.publish/versions.yml`. */
  version?: string;
  /**
   * Steps the Test and Build, Pack & Publish workflows run before git-flow's action, for a
   * toolchain git-flow's actions don't set up (they set up Node and pnpm). For schematics that
   * build on this one: `[{ name: 'Setup .NET', uses: 'actions/setup-dotnet@v5', with: {...} }]`.
   */
  setupSteps?: WorkflowStep[];
}

/** A registry `--registries` can name, as it goes into `.publish/registries.yml`. */
type RegistryFactory = (owner: string, scope: string) => Record<string, string>;

/** The registries `init` knows, by the name `.publish/registries.yml` gives them. */
export const REGISTRIES: Record<string, RegistryFactory> = {
  'github-npm': (_owner, scope) => ({
    type: 'npm',
    url: 'https://npm.pkg.github.com',
    scope,
    auth: 'GITHUB_TOKEN',
  }),
  'github-nuget': (owner) => ({
    type: 'nuget',
    url: `https://nuget.pkg.github.com/${owner}/index.json`,
    auth: 'GITHUB_TOKEN',
  }),
  ghcr: (owner) => ({
    type: 'docker',
    registry: 'ghcr.io',
    namespace: owner.toLowerCase(),
    auth: 'GITHUB_TOKEN',
  }),
  npm: (_owner, scope) => ({
    type: 'npm',
    url: 'https://registry.npmjs.org',
    scope,
    auth: 'NPM_TOKEN',
  }),
  nuget: () => ({
    type: 'nuget',
    url: 'https://api.nuget.org/v3/index.json',
    auth: 'NUGET_API_KEY',
  }),
};

/** The scope the git-flow toolchain installs from, on GitHub Packages. */
const TOOLCHAIN_SCOPE = '@cpdevtools';

/**
 * Puts a repo on git-flow, whatever it holds: the root package.json with the scripts and tooling,
 * `.publish/` (versions, registries, pinned dependencies, the dev-link map), the five git-flow
 * workflows, and the repo's npm scopes, prettier, syncpack and husky config. Works in an empty
 * folder. A file that already exists is left as it is; package.json, pnpm-workspace.yaml and
 * .gitignore only gain what they are missing, so running it again changes nothing. The one
 * exception is the tooling's versions: an older one in package.json or .publish/deps.yml is raised
 * (with the scripts syncpack 14 renamed), so running it again also brings a repo's tooling up.
 */
export function init(options: InitOptions): Rule {
  return chain([
    (tree: Tree, context: SchematicContext) => {
      const { owner, name } = repoTarget(tree, options, 'init');
      const scope = normalizeScope(options.scope ?? owner);
      const registries = registryEntries(
        options.registries ?? defaultRegistries(tree),
        owner,
        scope,
      );
      const setupSteps = options.setupSteps ?? [];
      const actions = { ...ACTIONS, ...stepActions(setupSteps) };

      generateFiles(
        tree,
        join(__dirname, 'files'),
        '/',
        {
          dot: '.',
          version: options.version ?? '0.1.0-alpha.0',
          registries: indent(stringify(registries), 2),
          npmScopes: npmScopes(registries, scope).join('\n'),
          setupSteps: renderSteps(setupSteps),
          npmDeps: Object.entries(NPM_DEV_DEPENDENCIES),
          actions: Object.entries(actions),
          syncpackSchema: SYNCPACK_SCHEMA,
        },
        { skipExisting: true },
      );
      raiseDepsFile(tree, '.publish/deps.yml', {
        npm: NPM_DEV_DEPENDENCIES,
        'github-actions': actions,
      });
      raiseSyncpackSchema(tree);
      updateRootPackage(tree, owner, name, scope);
      ensureReleaseAgeExclude(tree);
      ensureLines(tree, '.gitignore', GITIGNORE_LINES);
      // Prettier would rewrite the lockfile pnpm writes; also in a .prettierignore that was there.
      ensureLines(tree, '.prettierignore', PRETTIERIGNORE_LINES);

      context.logger.info(
        `${owner}/${name} on git-flow: run \`pnpm install\`, then \`${commandName('git-flow-schematics')} github\` to create the repo on GitHub.`,
      );
    },
    async (tree: Tree, context: SchematicContext) => {
      await formatFiles(tree, context);
    },
  ]);
}

export default init;

/**
 * The registries a repo publishes to when none are named: GitHub NuGet for a .NET workspace (a
 * root package.json with a `dotnetDomains` block), GitHub npm otherwise.
 */
function defaultRegistries(tree: Tree): string {
  const root = readJsonIfExists<Record<string, unknown>>(tree, 'package.json');
  return root && 'dotnetDomains' in root ? 'github-nuget' : 'github-npm';
}

/** `@acme` from `acme`, `@acme` or `Acme`. */
function normalizeScope(scope: string): string {
  return `@${scope.replace(/^@/, '').toLowerCase()}`;
}

/** The `registries:` map, in the order given. */
function registryEntries(
  names: string,
  owner: string,
  scope: string,
): Record<string, Record<string, string>> {
  const entries: Record<string, Record<string, string>> = {};
  for (const name of names
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean)) {
    const factory = REGISTRIES[name];
    if (!factory) {
      throw new SchematicsException(
        `Unknown registry "${name}". Known: ${Object.keys(REGISTRIES).join(', ')}.`,
      );
    }
    entries[name] = factory(owner, scope);
  }
  return entries;
}

/** The `.npmrc` lines: the toolchain's scope, and the repo's when it publishes to GitHub npm. */
function npmScopes(registries: Record<string, Record<string, string>>, scope: string): string[] {
  const scopes = new Set([TOOLCHAIN_SCOPE]);
  if (Object.values(registries).some((r) => r.url === 'https://npm.pkg.github.com')) {
    scopes.add(scope);
  }
  return [...scopes].map((s) => `${s}:registry=https://npm.pkg.github.com`);
}

/**
 * The setup steps as workflow YAML, indented into a job's `steps:`, each followed by a blank line
 * as the template's own steps are.
 */
function renderSteps(steps: readonly WorkflowStep[]): string {
  return steps.map((step) => indent(stringify([quoteInputs(step)]), 6) + '\n\n').join('');
}

/**
 * A step with its `with:` inputs single-quoted: action inputs are strings, and unquoted a version
 * like `10.0` would be read as the number 10.
 */
function quoteInputs(step: WorkflowStep): WorkflowStep {
  const inputs = step.with;
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) return step;
  const quoted = Object.entries(inputs).map(([key, value]) => {
    if (value === null || typeof value === 'object') return [key, value];
    const scalar = new Scalar(String(value));
    scalar.type = Scalar.QUOTE_SINGLE;
    return [key, scalar];
  });
  return { ...step, with: Object.fromEntries(quoted) };
}

/** `{ 'actions/setup-dotnet': 'v5' }` from the setup steps' `uses: actions/setup-dotnet@v5`. */
function stepActions(steps: readonly WorkflowStep[]): Record<string, string> {
  const actions: Record<string, string> = {};
  for (const step of steps) {
    const match = typeof step.uses === 'string' ? /^([^@]+)@(.+)$/.exec(step.uses) : null;
    if (match) actions[match[1]] = match[2];
  }
  return actions;
}

function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => (line ? pad + line : line))
    .join('\n');
}

/** The root package.json: name, metadata, the scripts and tooling. Existing values stay. */
function updateRootPackage(tree: Tree, owner: string, repo: string, scope: string): void {
  if (!tree.exists('package.json')) tree.create('package.json', '{}\n');
  updateJson<Record<string, unknown>>(tree, 'package.json', (pkg) => {
    pkg.name ??= `${scope}/${repo}`;
    pkg.version ??= '0.0.0-MAIN';
    pkg.private ??= true;
    pkg.author ??= owner;
    pkg.repository ??= `https://github.com/${owner}/${repo}`;
    pkg.homepage ??= `https://github.com/${owner}/${repo}`;
    pkg.engines ??= { node: '>=24' };
    pkg.packageManager = raisePackageManager(pkg.packageManager);
    pkg.scripts = addMissing(pkg.scripts, ROOT_SCRIPTS);
    pkg.devDependencies = addMissing(
      raiseOlder(pkg.devDependencies, NPM_DEV_DEPENDENCIES),
      NPM_DEV_DEPENDENCIES,
    );
    pkg.wireit = addMissing(pkg.wireit, ROOT_WIREIT);
    const syncpack = (pkg.devDependencies as Record<string, string>).syncpack;
    if (isAtLeast(syncpack, '14.0.0')) {
      pkg.scripts = renameSyncpackCommands(pkg.scripts);
      pkg.wireit = renameSyncpackCommands(pkg.wireit);
    }
  });
  sortPackageKeys(tree);
}

/**
 * The `packageManager` to write: {@link PACKAGE_MANAGER} when there is none or an older pnpm, the
 * existing value otherwise (a newer pnpm, one pinned with a hash, another package manager).
 */
function raisePackageManager(current: unknown): unknown {
  if (current === undefined) return PACKAGE_MANAGER;
  const [name, version] = typeof current === 'string' ? current.split('@') : [];
  const [, wanted] = PACKAGE_MANAGER.split('@');
  return name === 'pnpm' && isOlder(version, wanted) ? PACKAGE_MANAGER : current;
}

/**
 * Scripts or wireit configs with syncpack 13's commands swapped for 14's, where the whole command
 * is one of them. A command that only mentions one is the repo's own, and stays.
 */
function renameSyncpackCommands(entries: unknown): Record<string, unknown> {
  const renamed = (command: unknown) =>
    typeof command === 'string' ? (SYNCPACK_13_COMMANDS[command] ?? command) : command;
  return Object.fromEntries(
    Object.entries((entries ?? {}) as Record<string, unknown>).map(([key, value]) => {
      if (typeof value === 'string') return [key, renamed(value)];
      if (value && typeof value === 'object' && 'command' in value) {
        return [key, { ...value, command: renamed(value.command) }];
      }
      return [key, value];
    }),
  );
}

/** An existing `.syncpackrc.yml` that names an older syncpack's schema names this one's. */
function raiseSyncpackSchema(tree: Tree): void {
  const path = '.syncpackrc.yml';
  if (!tree.exists(path)) return;
  const text = tree.readText(path);
  const raised = text.replace(
    /https:\/\/unpkg\.com\/syncpack@([^/\s]+)\/(?:dist\/)?schema\.json/g,
    (url, version: string) =>
      isOlder(version, NPM_DEV_DEPENDENCIES.syncpack) ? SYNCPACK_SCHEMA : url,
  );
  if (raised !== text) tree.overwrite(path, raised);
}

/**
 * The root package.json's keys in the order `syncpack format` puts them: the repo's sortFirst
 * (.syncpackrc.yml) first, the rest alphabetically. Otherwise the first `pnpm format` reorders them.
 */
function sortPackageKeys(tree: Tree): void {
  const rc = tree.exists('.syncpackrc.yml')
    ? parseDocument(tree.readText('.syncpackrc.yml'))
    : undefined;
  const sortFirst = rc?.toJS()?.sortFirst as string[] | undefined;
  if (!Array.isArray(sortFirst)) return;
  // Written whole: updateJson keeps the existing key order.
  const pkg = JSON.parse(tree.readText('package.json')) as Record<string, unknown>;
  const first = sortFirst.filter((key) => key in pkg);
  const rest = Object.keys(pkg)
    .filter((key) => !sortFirst.includes(key))
    .sort();
  const sorted = Object.fromEntries([...first, ...rest].map((key) => [key, pkg[key]]));
  const text = JSON.stringify(sorted, null, 2) + '\n';
  if (text !== tree.readText('package.json')) tree.overwrite('package.json', text);
}

/** The entries of `defaults` that `existing` (an object, or nothing) has no key for, added to it. */
export function addMissing<T>(existing: unknown, defaults: Record<string, T>): Record<string, T> {
  const current = (existing ?? {}) as Record<string, T>;
  return {
    ...current,
    ...Object.fromEntries(Object.entries(defaults).filter(([k]) => !(k in current))),
  };
}

/**
 * pnpm-workspace.yaml's minimumReleaseAgeExclude with `names` added to it: by default the
 * prerelease toolchain. A collection building on `init` passes its own packages on top.
 */
export function ensureReleaseAgeExclude(
  tree: Tree,
  names: readonly string[] = RELEASE_AGE_EXCLUDE,
): void {
  const path = 'pnpm-workspace.yaml';
  const doc = parseDocument(tree.exists(path) ? tree.readText(path) : '');
  let list = doc.get('minimumReleaseAgeExclude');
  if (!isSeq(list)) {
    list = doc.createNode([]);
    doc.set('minimumReleaseAgeExclude', list);
    const pair = doc.contents && 'items' in doc.contents ? doc.contents.items.at(-1) : undefined;
    if (
      pair &&
      typeof pair === 'object' &&
      'key' in pair &&
      pair.key &&
      typeof pair.key === 'object'
    ) {
      (pair.key as { commentBefore?: string }).commentBefore =
        ' The git-flow toolchain ships as prereleases, so its packages are regularly younger than\n' +
        ' the release-age cutoff. Exclude them by name: a version-pinned entry shadows every later\n' +
        ' version of that package.';
    }
  }
  const seq = list as ReturnType<typeof doc.createNode> & {
    items: unknown[];
    add(v: unknown): void;
  };
  const present = new Set(
    seq.items.map((item) => String((item as { value?: unknown }).value ?? item)),
  );
  for (const name of names) {
    if (!present.has(name)) seq.add(doc.createNode(name));
  }
  const text = doc.toString();
  if (!tree.exists(path)) tree.create(path, text);
  else if (text !== tree.readText(path)) tree.overwrite(path, text);
}
