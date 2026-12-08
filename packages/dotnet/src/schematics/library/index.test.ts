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
      JSON.stringify({ ...readJsonFile(workspace, 'package.json'), name: '@acme/webservice-orders' }),
    );
    const tree = await runSchematic('library', { name: 'Integrations', packable: false }, workspace);
    const csproj = tree.readText('projects/Acme.Orders.Integrations/src/Acme.Orders.Integrations.csproj');
    expect(csproj).toContain('<RootNamespace>Acme.Orders.Integrations</RootNamespace>');
    expect(csproj).toContain('<IsPackable>false</IsPackable>');
    expect(csproj).not.toContain('PackageId');
    expect(readJsonFile(tree, 'projects/Acme.Orders.Integrations/package.json').name).toBe(
      '@acme/orders-integrations',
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

  it('keeps a package version the workspace already has', async () => {
    const workspace = await initialized();
    workspace.overwrite(
      'Directory.Packages.props',
      workspace
        .readText('Directory.Packages.props')
        .replace('</ItemGroup>', '  <PackageVersion Include="Injectio" Version="6.0.0" />\n  </ItemGroup>'),
    );
    const tree = await runSchematic('library', {}, workspace);
    const props = tree.readText('Directory.Packages.props');
    expect(props).toContain('<PackageVersion Include="Injectio" Version="6.0.0" />');
    expect(props.match(/Include="Injectio"/g)).toHaveLength(1);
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
