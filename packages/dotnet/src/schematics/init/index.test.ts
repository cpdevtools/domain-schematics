import { addProject, emptyWorkspace, readJsonFile, runSchematic } from '../../testing/workspace';

describe('init', () => {
  it('writes the config and the workspace files', async () => {
    const tree = await runSchematic('init', { rootNamespace: 'Acme.Orders' }, emptyWorkspace());

    expect(readJsonFile(tree, 'package.json').dotnetDomains).toEqual({
      rootNamespace: 'Acme.Orders',
      projects: 'projects',
      framework: 'net11.0',
    });
    expect(tree.readText('Directory.Build.props')).toContain(
      '<TargetFramework>net11.0</TargetFramework>',
    );
    expect(tree.readText('Directory.Build.props')).toContain(
      '<NuGetAuditMode>all</NuGetAuditMode>',
    );
    expect(tree.readText('Directory.Build.props')).not.toContain('TreatWarningsAsErrors');
    expect(tree.readText('.copilotignore')).toContain('**/bin/\n**/obj/\n');
    expect(tree.readText('Directory.Packages.props')).toContain(
      '<PackageVersion Include="NsDepCop" Version="3.3.0" />',
    );
    expect(tree.readText('nuget.config')).toContain('<package pattern="*" />');
    expect(readJsonFile(tree, 'global.json').test.runner).toBe('Microsoft.Testing.Platform');
    expect(readJsonFile(tree, '.config/dotnet-tools.json').tools.csharpier.version).toBe('1.4.2');
    expect(tree.readText('.editorconfig')).toContain('dotnet_style_namespace_match_folder');
    expect(tree.readText('.gitignore')).toBe('[Bb]in/\n[Oo]bj/\n');

    const nsdepcop = tree.readText('projects/config.nsdepcop');
    expect(nsdepcop).toContain('<NsDepCopConfig ChildCanDependOnParentImplicitly="true">');
    expect(nsdepcop).toContain('Acme.Orders.Api.*');
    expect(nsdepcop.match(/<Disallowed /g)).toHaveLength(4);
    expect(nsdepcop).toContain(
      String.raw`<Disallowed From="/^Acme\.Orders\.(?!Api(\.|$)).+\.Api(\..+)?$/" To="/^Acme\.Orders\.(?!Api(\.|$)).+\.(Data|Provide)(\..+)?$/" />`,
    );
  });

  it('takes the root namespace from the existing projects', async () => {
    const workspace = emptyWorkspace();
    addProject(workspace, 'Acme.Orders');
    addProject(workspace, 'Acme.Orders.Api');
    addProject(workspace, 'Acme.Orders.Tests');
    const tree = await runSchematic('init', {}, workspace);
    expect(readJsonFile(tree, 'package.json').dotnetDomains.rootNamespace).toBe('Acme.Orders');
  });

  it('leaves existing files and keeps .gitignore lines that are there', async () => {
    const workspace = emptyWorkspace();
    workspace.create('Directory.Build.props', '<Project><!-- ours --></Project>\n');
    workspace.create('.gitignore', 'node_modules/\n[Bb]in/');
    const tree = await runSchematic('init', { rootNamespace: 'Acme.Orders' }, workspace);
    expect(tree.readText('Directory.Build.props')).toBe('<Project><!-- ours --></Project>\n');
    expect(tree.readText('.gitignore')).toBe('node_modules/\n[Bb]in/\n[Oo]bj/\n');
    expect(tree.exists('Directory.Packages.props')).toBe(true);
  });

  it('keeps an existing config, and options win over it', async () => {
    const workspace = emptyWorkspace();
    workspace.overwrite(
      'package.json',
      JSON.stringify({
        name: 'acme-orders',
        dotnetDomains: { rootNamespace: 'Acme.Orders', projects: 'src', framework: 'net10.0' },
      }),
    );
    const tree = await runSchematic('init', { framework: 'net11.0' }, workspace);
    expect(readJsonFile(tree, 'package.json').dotnetDomains).toEqual({
      rootNamespace: 'Acme.Orders',
      projects: 'src',
      framework: 'net11.0',
    });
    expect(tree.exists('src/config.nsdepcop')).toBe(true);
  });

  it('needs a root namespace when there are no projects, and a valid one', async () => {
    await expect(runSchematic('init', {}, emptyWorkspace())).rejects.toThrow(
      'dotnet-schematics init Acme.Orders',
    );
    await expect(
      runSchematic('init', { rootNamespace: 'acme-orders' }, emptyWorkspace()),
    ).rejects.toThrow('is not a namespace');
  });
});
