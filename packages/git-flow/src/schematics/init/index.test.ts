import { parse } from 'yaml';
import { emptyTree, readJsonFile, runSchematic, workspace } from '../../testing/workspace';

const WORKFLOWS = [
  'build-pack-publish',
  'cleanup-deleted-branch',
  'cleanup-scheduled',
  'create-release-pr',
  'test',
];

describe('init', () => {
  it('sets up an empty folder', async () => {
    const tree = await runSchematic('init', { repo: 'orders', owner: 'Acme' }, emptyTree());

    const pkg = readJsonFile(tree, 'package.json');
    expect(pkg).toMatchObject({
      name: '@acme/orders',
      version: '0.0.0-MAIN',
      private: true,
      author: 'Acme',
      repository: 'https://github.com/Acme/orders',
      packageManager: 'pnpm@11.7.0',
    });
    expect(pkg.scripts.gitflow).toBe('gitflow');
    expect(pkg.scripts.build).toBe('pnpm run --recursive --if-present build');
    expect(pkg.devDependencies['@cpdevtools/git-flow-cli']).toBe('^1.3.0');
    expect(Object.keys(pkg).slice(0, 3)).toEqual(['name', 'version', 'private']);

    expect(parse(tree.readText('.publish/versions.yml'))).toEqual({
      '0.0.0-MAIN': '0.1.0-alpha.0',
    });
    expect(parse(tree.readText('.publish/registries.yml'))).toEqual({
      registries: {
        'github-npm': {
          type: 'npm',
          url: 'https://npm.pkg.github.com',
          scope: '@acme',
          auth: 'GITHUB_TOKEN',
        },
      },
    });
    const deps = parse(tree.readText('.publish/deps.yml'));
    expect(deps.npm.wireit).toBe('^0.14.13');
    expect(deps['github-actions']['actions/checkout']).toBe('v7');

    for (const workflow of WORKFLOWS) {
      expect(() => parse(tree.readText(`.github/workflows/${workflow}.yml`))).not.toThrow();
    }
    const test = parse(tree.readText('.github/workflows/test.yml'));
    expect(test.jobs.test.steps.map((s: { name: string }) => s.name)).toEqual([
      'Checkout',
      'Run Tests',
    ]);
    // Test runs on push alone: there is no workflow_dispatch input to read a setting from.
    expect(test.jobs.test.steps.at(-1).with).toEqual({
      mode: 'test-optional',
      'fail-fast': 'false',
      token: '${{ secrets.GITHUB_TOKEN }}',
    });

    expect(tree.readText('.npmrc')).toContain('@cpdevtools:registry=https://npm.pkg.github.com\n');
    expect(tree.readText('.npmrc')).toContain('@acme:registry=https://npm.pkg.github.com\n');
    const npmrcSettings = tree
      .readText('.npmrc')
      .split('\n')
      .filter((l) => !l.startsWith('#'));
    expect(npmrcSettings.join('\n')).not.toContain('_authToken');
    expect(tree.readText('.husky/pre-commit')).toContain('syncpack format');
    expect(tree.readText('.husky/pre-commit')).toContain(
      'pnpm run -r --if-present git.pre-commit\ngit add -u',
    );
    // Project scripts run git from their own folder; in a linked worktree that needs the root named.
    const hook = tree.readText('.husky/pre-commit');
    expect(hook).toContain('GIT_WORK_TREE="$(git rev-parse --show-toplevel)"\nexport GIT_WORK_TREE');
    expect(hook.indexOf('export GIT_WORK_TREE')).toBeLessThan(hook.indexOf('pnpm run -r'));
    expect(tree.exists('.prettierrc')).toBe(true);
    expect(tree.readText('.prettierignore')).toContain('pnpm-lock.yaml\n');
    expect(tree.exists('.syncpackrc.yml')).toBe(true);
    expect(tree.readText('.gitignore')).toBe('node_modules/\n.wireit/\n');
    expect(parse(tree.readText('pnpm-workspace.yaml')).minimumReleaseAgeExclude).toContain(
      '@cpdevtools/git-flow',
    );
  });

  it('takes owner and repo from the root package.json', async () => {
    const tree = await runSchematic(
      'init',
      {},
      workspace({ name: 'orders-workspace', repository: 'https://github.com/acme/orders' }),
    );
    const pkg = readJsonFile(tree, 'package.json');
    expect(pkg.name).toBe('orders-workspace');
    expect(pkg.homepage).toBe('https://github.com/acme/orders');
  });

  it('writes the registries named, in that order', async () => {
    const tree = await runSchematic(
      'init',
      { owner: 'Acme', repo: 'orders', registries: 'github-nuget, ghcr, github-npm' },
      emptyTree(),
    );
    const { registries } = parse(tree.readText('.publish/registries.yml'));
    expect(Object.keys(registries)).toEqual(['github-nuget', 'ghcr', 'github-npm']);
    expect(registries['github-nuget'].url).toBe('https://nuget.pkg.github.com/Acme/index.json');
    expect(registries.ghcr.namespace).toBe('acme');
  });

  it('Init_DotnetWorkspace_WritesTheNuGetRegistryAlone', async () => {
    const tree = emptyTree();
    tree.create(
      'package.json',
      JSON.stringify({ dotnetDomains: { rootNamespace: 'Acme.Orders' } }),
    );
    const result = await runSchematic('init', { owner: 'Acme', repo: 'orders' }, tree);
    const { registries } = parse(result.readText('.publish/registries.yml'));
    expect(Object.keys(registries)).toEqual(['github-nuget']);
  });

  it('Init_Empty_WritesSortAzWithoutScripts', async () => {
    const tree = await runSchematic('init', { owner: 'Acme', repo: 'orders' }, emptyTree());
    expect(parse(tree.readText('.syncpackrc.yml')).sortAz).toEqual([
      'contributors',
      'dependencies',
      'devDependencies',
      'keywords',
      'peerDependencies',
    ]);
  });

  it('names only the toolchain scope in .npmrc without GitHub npm', async () => {
    const tree = await runSchematic(
      'init',
      { owner: 'acme', repo: 'orders', registries: 'github-nuget' },
      emptyTree(),
    );
    expect(tree.readText('.npmrc')).not.toContain('@acme:');
  });

  it('refuses a registry it does not know', async () => {
    await expect(
      runSchematic(
        'init',
        { owner: 'acme', repo: 'orders', registries: 'artifactory' },
        emptyTree(),
      ),
    ).rejects.toThrow(/Unknown registry "artifactory"/);
  });

  it('runs the setup steps before the git-flow actions and pins their actions', async () => {
    const tree = await runSchematic(
      'init',
      {
        owner: 'acme',
        repo: 'orders',
        setupSteps: [
          {
            name: 'Setup .NET',
            uses: 'actions/setup-dotnet@v5',
            with: { 'dotnet-version': '11.x' },
          },
        ],
      },
      emptyTree(),
    );
    const test = parse(tree.readText('.github/workflows/test.yml'));
    expect(test.jobs.test.steps.map((s: { name: string }) => s.name)).toEqual([
      'Checkout',
      'Setup .NET',
      'Run Tests',
    ]);
    expect(test.jobs.test.steps[1].with['dotnet-version']).toBe('11.x');
    // Laid out as the template's own steps: inputs quoted, a blank line after the step.
    expect(tree.readText('.github/workflows/test.yml')).toContain(
      "          dotnet-version: '11.x'\n\n      - name: Run Tests\n",
    );
    const build = parse(tree.readText('.github/workflows/build-pack-publish.yml'));
    expect(build.jobs['build-pack'].steps.map((s: { name?: string }) => s.name)).toEqual([
      undefined,
      'Setup .NET',
      'Build and Pack',
    ]);
    expect(
      parse(tree.readText('.publish/deps.yml'))['github-actions']['actions/setup-dotnet'],
    ).toBe('v5');
  });

  it('keeps a version input a string', async () => {
    const tree = await runSchematic(
      'init',
      {
        owner: 'acme',
        repo: 'orders',
        setupSteps: [
          { name: 'Setup Go', uses: 'actions/setup-go@v6', with: { 'go-version': '1.20' } },
        ],
      },
      emptyTree(),
    );
    const test = parse(tree.readText('.github/workflows/test.yml'));
    expect(test.jobs.test.steps[1].with['go-version']).toBe('1.20');
  });

  it('keeps what is there, and a second run changes nothing', async () => {
    const before = workspace({
      name: '@acme/orders',
      repository: 'https://github.com/acme/orders',
      scripts: { build: 'pnpm run --recursive --workspace-concurrency=1 build' },
    });
    before.create('.publish/versions.yml', '0.0.0-MAIN: 2.0.0-rc.1\n');
    before.create('.gitignore', 'dist/\nnode_modules/');
    before.create('.prettierignore', 'generated/\n');

    const once = await runSchematic('init', {}, before);
    expect(once.readText('.publish/versions.yml')).toBe('0.0.0-MAIN: 2.0.0-rc.1\n');
    expect(readJsonFile(once, 'package.json').scripts.build).toBe(
      'pnpm run --recursive --workspace-concurrency=1 build',
    );
    expect(once.readText('.gitignore')).toBe('dist/\nnode_modules/\n.wireit/\n');
    expect(once.readText('.prettierignore')).toBe('generated/\npnpm-lock.yaml\n');

    const files = once.files.map((path) => [path, once.readText(path)]);
    const twice = await runSchematic('init', {}, once);
    expect(twice.files.map((path) => [path, twice.readText(path)])).toEqual(files);
  });
});
