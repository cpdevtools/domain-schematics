/**
 * The root tooling `init` adds to package.json and pins in .publish/deps.yml. In a repo that has
 * them already, an older version is raised to these and a newer one stays.
 */
export const NPM_DEV_DEPENDENCIES: Record<string, string> = {
  '@cpdevtools/git-flow': '^1.5.1',
  '@cpdevtools/git-flow-cli': '^1.5.1',
  '@cpdevtools/ts-dev-utilities-cli': '^1.2.2',
  husky: '^9.1.7',
  prettier: '^3.10.2',
  syncpack: '^15.5.0',
  wireit: '^0.15.0',
};

/** The root package.json's `packageManager`. An older pnpm there is raised to it. */
export const PACKAGE_MANAGER = 'pnpm@12.29.0';

/** The JSON schema `.syncpackrc.yml` names, for the syncpack version above. */
export const SYNCPACK_SCHEMA = `https://unpkg.com/syncpack@${NPM_DEV_DEPENDENCIES.syncpack.replace(/^[\^~]/, '')}/schema.json`;

/**
 * syncpack 13's commands and what replaced them in 14: `init` moves a repo's scripts and wireit
 * commands over when its syncpack is 14 or later.
 */
export const SYNCPACK_13_COMMANDS: Record<string, string> = {
  'syncpack list-mismatches': 'syncpack lint',
  'syncpack fix-mismatches': 'syncpack fix',
};

/**
 * The GitHub actions git-flow's actions run, pinned in .publish/deps.yml; setup steps add theirs.
 * An older ref in an existing deps.yml is raised to these.
 */
export const ACTIONS: Record<string, string> = {
  'actions/checkout': 'v7',
  'actions/setup-node': 'v7',
  'pnpm/action-setup': 'v6',
};

/** Packages younger than pnpm's release-age cutoff by design (they ship as prereleases). */
export const RELEASE_AGE_EXCLUDE = [
  '@cpdevtools/git-flow',
  '@cpdevtools/git-flow-cli',
  '@cpdevtools/ts-dev-utilities',
  '@cpdevtools/ts-dev-utilities-cli',
  '@oclif/core',
];

/**
 * The root scripts: every project's build, test and format, and the git-flow and repo chores. A
 * schematic that builds on `init` and needs its own (`--workspace-concurrency=1`, a `prepare` that
 * also restores tools) writes them before running it: `init` only adds the missing ones.
 */
export const ROOT_SCRIPTS: Record<string, string> = {
  build: 'pnpm run --recursive --if-present build',
  check: 'wireit',
  clean: 'wireit',
  fix: 'wireit',
  format: 'wireit',
  gitflow: 'gitflow',
  postinstall: 'devutil dev-link auto',
  prepare: 'husky || true',
  reset: 'wireit',
  test: 'pnpm run --recursive --if-present test',
};

export const ROOT_WIREIT: Record<string, unknown> = {
  check: { dependencies: ['check.syncpack', 'check.deps'] },
  'check.deps': { command: 'devutil dep-versions check .publish/deps.yml' },
  'check.syncpack': { command: 'syncpack lint' },
  fix: { dependencies: ['fix.deps', 'fix.syncpack', 'fix.git-remove-tags', 'format'] },
  'fix.deps': { command: 'devutil dep-versions fix .publish/deps.yml', cache: false },
  'fix.git-remove-tags': { command: 'git tag | xargs -r git tag -d', cache: false },
  'fix.syncpack': { command: 'syncpack fix', dependencies: ['fix.deps'] },
  format: { dependencies: ['format.prettier', 'format.projects'] },
  'format.syncpack': { command: 'syncpack format' },
  'format.prettier': {
    command: 'prettier --write --ignore-unknown .',
    dependencies: ['format.syncpack'],
  },
  'format.projects': {
    command: 'pnpm run --recursive --if-present format',
    cache: false,
  },
  clean: { dependencies: ['clean.install'] },
  'clean.git': { command: 'git clean -dfX', cache: false },
  'clean.install': { command: 'pnpm install', dependencies: ['clean.git'], cache: false },
  reset: { dependencies: ['reset.git', 'pnpm.install'] },
  'reset.git': { command: 'git reset --hard', cache: false },
  'pnpm.install': { command: 'pnpm install', cache: false },
};

/** The `.gitignore` lines `init` makes sure of. */
export const GITIGNORE_LINES = ['node_modules/', '.wireit/'];

/** The `.prettierignore` lines `init` makes sure of, also in a file the repo already had. */
export const PRETTIERIGNORE_LINES = ['pnpm-lock.yaml'];
