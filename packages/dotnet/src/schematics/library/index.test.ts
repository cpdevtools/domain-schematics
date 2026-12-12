import type { Tree } from '@angular-devkit/schematics';
import { emptyWorkspace, readJsonFile, runSchematic } from '../../testing/workspace';

async function initialized(): Promise<Tree> {
  return runSchematic('init', { rootNamespace: 'Acme.Orders' }, emptyWorkspace());
}

describe('library', () => {
  it('creates the root library with its config, package and the package versions', async () => {
    const tree = await runSchematic('library', {}, await initialized());

    const csproj = tree.readText('projects/Acme.Orders/src/Acme.Orders.csproj');
    expect(csproj).toContain('<RootNamespace>Acme.Orders</RootNamespace>');
    expect(csproj).toContain('<PackageId>Acme.Orders</PackageId>');
    expect(csproj).not.toContain('IsPackable');
    expect(csproj).toContain('<InternalsVisibleTo Include="Acme.Orders.Tests" />');
    expect(csproj).toContain('Writes AddAcmeOrders()');
    expect(csproj).toContain('<PackageReference Include="Injectio" PrivateAssets="all" />');
    expect(csproj).toContain('<PackageReference Include="NsDepCop" PrivateAssets="all" />');
    expect(tree.readText('projects/Acme.Orders/src/config.nsdepcop')).toContain(
      '<NsDepCopConfig InheritanceDepth="2" />',
    );

    const pkg = readJsonFile(tree, 'projects/Acme.Orders/package.json');
    expect(pkg.name).toBe('orders');
    expect(pkg.description).toBe('Acme.Orders');
    expect(pkg.scripts.build).toBe('dotnet build src/');

    const props = tree.readText('Directory.Packages.props');
    expect(props.match(/Include="NsDepCop"/g)).toHaveLength(1);
    expect(props).toContain(
      '    <PackageVersion Include="NsDepCop" Version="3.3.0" />\n    <PackageVersion Include="Injectio" Version="6.3.0" />\n  </ItemGroup>',
    );
    expect(tree.readText('pnpm-workspace.yaml')).toBe("packages:\n  - 'projects/*'\n");
  });

  it('creates a named library that is not published', async () => {
    const workspace = await initialized();
    workspace.overwrite(
      'package.json',
      JSON.stringify({
        ...readJsonFile(workspace, 'package.json'),
        name: '@acme/webservice-orders',
      }),
    );
    const tree = await runSchematic(
      'library',
      { name: 'Integrations', packable: false },
      workspace,
    );
    const csproj = tree.readText(
      'projects/Acme.Orders.Integrations/src/Acme.Orders.Integrations.csproj',
    );
    expect(csproj).toContain('<RootNamespace>Acme.Orders.Integrations</RootNamespace>');
    expect(csproj).toContain('<IsPackable>false</IsPackable>');
    expect(csproj).not.toContain('PackageId');
    expect(csproj).not.toContain('DebugType');
    expect(tree.exists('projects/Acme.Orders.Integrations/release-artifacts.yml')).toBe(false);
    expect(
      readJsonFile(tree, 'projects/Acme.Orders.Integrations/package.json').scripts[
        'github.actions.pack'
      ],
    ).toBeUndefined();
    expect(readJsonFile(tree, 'projects/Acme.Orders.Integrations/package.json').name).toBe(
      '@acme/orders-integrations',
    );
  });

  it('gives a packable library its release: the dotnet-lib artifact, the pack script, embedded symbols', async () => {
    const tree = await runSchematic('library', {}, await initialized());

    expect(tree.readText('projects/Acme.Orders/release-artifacts.yml')).toContain(
      'artifacts:\n  - type: dotnet-lib\n    name: Acme.Orders\n    project: src/Acme.Orders.csproj\n    registries:\n      - github-nuget\n',
    );
    expect(
      readJsonFile(tree, 'projects/Acme.Orders/package.json').scripts['github.actions.pack'],
    ).toBe('gitflow pack');
    const csproj = tree.readText('projects/Acme.Orders/src/Acme.Orders.csproj');
    expect(csproj).toContain('<DebugType>embedded</DebugType>');
    expect(csproj).toContain('<EmbedAllSources>true</EmbedAllSources>');
    expect(csproj).not.toContain('<Description>');
  });

  it('publishes to the first NuGet registry in .publish/registries.yml', async () => {
    const workspace = await initialized();
    workspace.create(
      '.publish/registries.yml',
      'registries:\n  github-npm:\n    type: npm\n  nuget:\n    type: nuget\n  github-nuget:\n    type: nuget\n',
    );
    const tree = await runSchematic('library', {}, workspace);
    expect(tree.readText('projects/Acme.Orders/release-artifacts.yml')).toContain(
      'registries:\n      - nuget\n',
    );
  });

  it('puts the description in the package and its package.json', async () => {
    const tree = await runSchematic(
      'library',
      { description: 'Orders & their lines' },
      await initialized(),
    );
    expect(tree.readText('projects/Acme.Orders/src/Acme.Orders.csproj')).toContain(
      '<Description>Orders &amp; their lines</Description>',
    );
    expect(readJsonFile(tree, 'projects/Acme.Orders/package.json').description).toBe(
      'Orders & their lines',
    );
  });

  it('adds the projects folder to an existing pnpm workspace, keeping its comments', async () => {
    const workspace = await initialized();
    workspace.create('pnpm-workspace.yaml', "# ours\npackages:\n  - 'tools/*'\n");
    const tree = await runSchematic('library', {}, workspace);
    const yaml = tree.readText('pnpm-workspace.yaml');
    expect(yaml).toContain('# ours');
    expect(yaml).toContain('tools/*');
    expect(yaml).toContain('projects/*');
  });

  it('Library_WorkspaceWithOtherKeys_PutsPackagesFirst', async () => {
    const workspace = await initialized();
    workspace.create('pnpm-workspace.yaml', 'minimumReleaseAgeExclude:\n  - tool\n');
    const tree = await runSchematic('library', {}, workspace);
    expect(tree.readText('pnpm-workspace.yaml')).toBe(
      'packages:\n  - projects/*\nminimumReleaseAgeExclude:\n  - tool\n',
    );
  });

  it('Library_RepositoryInPackageJson_WritesPackageProjectUrl', async () => {
    const workspace = await initialized();
    workspace.overwrite(
      'package.json',
      JSON.stringify({
        ...readJsonFile(workspace, 'package.json'),
        repository: 'git+https://github.com/acme/orders.git',
      }),
    );
    const tree = await runSchematic('library', {}, workspace);
    expect(tree.readText('projects/Acme.Orders/src/Acme.Orders.csproj')).toContain(
      '<PackageProjectUrl>https://github.com/acme/orders</PackageProjectUrl>',
    );
  });

  it('keeps a package version the workspace already has', async () => {
    const workspace = await initialized();
    workspace.overwrite(
      'Directory.Packages.props',
      workspace
        .readText('Directory.Packages.props')
        .replace(
          '</ItemGroup>',
          '  <PackageVersion Include="Injectio" Version="6.0.0" />\n  </ItemGroup>',
        ),
    );
    const tree = await runSchematic('library', {}, workspace);
    const props = tree.readText('Directory.Packages.props');
    expect(props).toContain('<PackageVersion Include="Injectio" Version="6.0.0" />');
    expect(props.match(/Include="Injectio"/g)).toHaveLength(1);
  });

  it('Library_NamedWithRootLibrary_ReferencesRootLibrary', async () => {
    const withRoot = await runSchematic('library', {}, await initialized());
    const tree = await runSchematic('library', { name: 'Integrations', packable: false }, withRoot);

    expect(
      tree.readText('projects/Acme.Orders.Integrations/src/Acme.Orders.Integrations.csproj'),
    ).toContain(
      '  <ItemGroup>\n    <ProjectReference Include="..\\..\\Acme.Orders\\src\\Acme.Orders.csproj" />\n  </ItemGroup>\n</Project>',
    );
    expect(
      readJsonFile(tree, 'projects/Acme.Orders.Integrations/package.json').dependencies,
    ).toEqual({
      [readJsonFile(tree, 'projects/Acme.Orders/package.json').name]: 'workspace:*',
    });
    expect(tree.readText('projects/Acme.Orders/src/Acme.Orders.csproj')).not.toContain(
      'ProjectReference',
    );
    expect(readJsonFile(tree, 'projects/Acme.Orders/package.json').dependencies).toBeUndefined();
  });

  it('Library_NamedWithoutRootLibrary_ReferencesNothing', async () => {
    const tree = await runSchematic(
      'library',
      { name: 'Integrations', packable: false },
      await initialized(),
    );

    expect(
      tree.readText('projects/Acme.Orders.Integrations/src/Acme.Orders.Integrations.csproj'),
    ).not.toContain('ProjectReference');
    expect(
      readJsonFile(tree, 'projects/Acme.Orders.Integrations/package.json').dependencies,
    ).toBeUndefined();
  });

  it('refuses an existing project, a bad name and a workspace without init', async () => {
    const tree = await runSchematic('library', {}, await initialized());
    await expect(runSchematic('library', {}, tree)).rejects.toThrow('already exists');
    await expect(runSchematic('library', { name: 'my-lib' }, tree)).rejects.toThrow(
      'is not a project name',
    );
    await expect(runSchematic('library', {}, emptyWorkspace())).rejects.toThrow(
      'dotnet-schematics init',
    );
  });
});
