import { fakeWorkspace, readJsonFile, run, runSchematic } from '../../testing/workspace';
import { ngAdd } from './index';

describe('ng add', () => {
  it('writes the config, registers the collection and sets up Sheriff', async () => {
    const tree = await fakeWorkspace();
    const root = readJsonFile(tree, 'package.json');
    expect(root.domainPackages).toEqual({
      scope: '@acme/',
      prefix: 'acme',
      apps: 'apps',
      packages: 'packages',
      libs: 'libs',
      sheriffConfig: 'sheriff.config.ts',
    });
    expect(root.scripts['generate.domain']).toBe('ng generate domain');
    expect(root.scripts['check.boundaries']).toBe('sheriff verify web');
    expect(root.devDependencies['@softarc/sheriff-core']).toBe('^0.20.0');
    expect(readJsonFile(tree, 'angular.json').cli.schematicCollections).toEqual([
      '@cpdevtools/angular-schematics',
    ]);
    expect(
      readJsonFile(tree, '.vscode/settings.json')['typescript.preferences.importModuleSpecifier'],
    ).toBe('non-relative');
    const sheriff = tree.readText('sheriff.config.ts');
    expect(sheriff).toContain("web: 'apps/web/src/main.ts'");
    expect(sheriff).toContain('const domains: Record<string, readonly string[]> = {};');
    expect(tree.exists('tools/eslint-sheriff.mjs')).toBe(true);
    // The root tsconfig keeps its comment.
    expect(tree.readText('tsconfig.json')).toContain('// comments survive edits');
  });

  it('infers the scope from the existing packages and the prefix from the app', async () => {
    const tree = await fakeWorkspace({
      installed: false,
      scope: '@myrddraall/heroes-replay-stats-',
      prefix: 'hrs',
    });
    tree.create(
      'packages/common/package.json',
      JSON.stringify({ name: '@myrddraall/heroes-replay-stats-common' }),
    );
    tree.create(
      'libs/signals/package.json',
      JSON.stringify({ name: '@myrddraall/heroes-replay-stats-signals' }),
    );
    const result = await run(ngAdd({ skipInstall: true }), tree);
    const config = readJsonFile(result, 'package.json').domainPackages;
    expect(config.scope).toBe('@myrddraall/heroes-replay-stats-');
    expect(config.prefix).toBe('hrs');
  });

  it('infers the scope from packages in nested folders, and writes the folders without a trailing slash', async () => {
    const tree = await fakeWorkspace({ installed: false, apps: 'src/apps' });
    tree.create(
      'src/packages/common/package.json',
      JSON.stringify({ name: '@myrddraall/heroes-replay-stats-common' }),
    );
    tree.create(
      'src/libs/signals/package.json',
      JSON.stringify({ name: '@myrddraall/heroes-replay-stats-signals' }),
    );
    tree.overwrite(
      'pnpm-workspace.yaml',
      "packages:\n  - 'src/apps/*'\n  - 'src/libs/*'\n  - 'src/packages/*'\n",
    );
    const result = await run(
      ngAdd({ packages: 'src/packages/', libs: './src/libs', skipInstall: true }),
      tree,
    );
    const config = readJsonFile(result, 'package.json').domainPackages;
    expect(config.scope).toBe('@myrddraall/heroes-replay-stats-');
    expect(config.packages).toBe('src/packages');
    expect(config.libs).toBe('src/libs');
  });

  it('uses the default folders when neither an option nor the config names them', async () => {
    const tree = await runSchematic(
      'ng-add',
      { skipInstall: true },
      await fakeWorkspace({ installed: false }),
    );
    const config = readJsonFile(tree, 'package.json').domainPackages;
    expect(config.apps).toBe('apps');
    expect(config.packages).toBe('packages');
    expect(config.libs).toBe('libs');
  });

  it('keeps the configured folders when it runs again', async () => {
    let tree = await runSchematic(
      'ng-add',
      { apps: 'sites', packages: 'domains', libs: 'shared', skipInstall: true },
      await fakeWorkspace({ installed: false }),
    );
    tree = await runSchematic('ng-add', { skipInstall: true }, tree);
    const config = readJsonFile(tree, 'package.json').domainPackages;
    expect(config.apps).toBe('sites');
    expect(config.packages).toBe('domains');
    expect(config.libs).toBe('shared');
  });

  it('replaces only the folders passed when it runs again', async () => {
    let tree = await runSchematic(
      'ng-add',
      { packages: 'domains', skipInstall: true },
      await fakeWorkspace({ installed: false }),
    );
    tree = await runSchematic('ng-add', { libs: 'shared', skipInstall: true }, tree);
    const config = readJsonFile(tree, 'package.json').domainPackages;
    expect(config.packages).toBe('domains');
    expect(config.libs).toBe('shared');
  });
});
