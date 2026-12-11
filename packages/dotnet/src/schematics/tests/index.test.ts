import type { Tree } from '@angular-devkit/schematics';
import { emptyWorkspace, readJsonFile, runSchematic } from '../../testing/workspace';

const DIR = 'projects/Acme.Orders.Tests';

async function initialized(): Promise<Tree> {
  return runSchematic('init', { rootNamespace: 'Acme.Orders' }, emptyWorkspace());
}

describe('tests', () => {
  it('references every project, with hosts for the libraries and the service', async () => {
    let tree = await initialized();
    tree = await runSchematic('library', {}, tree);
    tree = await runSchematic('library', { name: 'Integrations' }, tree);
    tree = await runSchematic('service', {}, tree);
    tree = await runSchematic('tests', {}, tree);

    const csproj = tree.readText(`${DIR}/src/Acme.Orders.Tests.csproj`);
    expect(csproj).toContain('<OutputType>Exe</OutputType>');
    expect(csproj).toContain('<PackageReference Include="xunit.v3" />');
    expect(csproj).toContain('<PackageReference Include="Microsoft.AspNetCore.Mvc.Testing" />');
    expect(csproj).toContain(
      [
        '    <ProjectReference Include="..\\..\\Acme.Orders\\src\\Acme.Orders.csproj" />',
        '    <ProjectReference Include="..\\..\\Acme.Orders.Api\\src\\Acme.Orders.Api.csproj" />',
        '    <ProjectReference Include="..\\..\\Acme.Orders.Integrations\\src\\Acme.Orders.Integrations.csproj" />',
      ].join('\n'),
    );

    expect(tree.readText(`${DIR}/src/Support/ServiceTestHost.cs`)).toContain(
      '        services.AddAcmeOrders();\n        services.AddAcmeOrdersIntegrations();\n        _provider =',
    );
    expect(tree.exists(`${DIR}/src/RegistrationsTests.cs`)).toBe(true);
    expect(tree.readText(`${DIR}/src/Support/ApiTestHost.cs`)).toContain(
      'public sealed class ApiTestHost : WebApplicationFactory<Program>',
    );
    expect(tree.readText(`${DIR}/src/Support/ApiTestHost.cs`)).toContain(
      'public Task<HttpResponseMessage> Get(string path) =>',
    );
    // One short line whatever the path, so CSharpier leaves it alone when a schematic on top of
    // this one swaps in a longer path.
    expect(tree.readText(`${DIR}/src/OpenApiDocumentTests.cs`)).toContain(
      '        var response = await host.Get("/openapi/v1.json");\n',
    );

    expect(readJsonFile(tree, `${DIR}/package.json`)).toMatchObject({
      name: 'orders-tests',
      scripts: { test: 'dotnet test --project src/' },
      dependencies: {
        orders: 'workspace:*',
        'orders-api': 'workspace:*',
        'orders-integrations': 'workspace:*',
      },
    });
    const packages = tree.readText('Directory.Packages.props');
    expect(packages).toContain('<PackageVersion Include="xunit.v3" Version="4.0.4" />');
    expect(packages).toContain(
      '<PackageVersion Include="Microsoft.AspNetCore.Mvc.Testing" Version="11.0.1" />',
    );
  });

  it('creates an empty project when there is nothing to test', async () => {
    const tree = await runSchematic('tests', {}, await initialized());

    const csproj = tree.readText(`${DIR}/src/Acme.Orders.Tests.csproj`);
    expect(csproj).not.toContain('ProjectReference');
    expect(csproj).not.toContain('Mvc.Testing');
    expect(tree.exists(`${DIR}/src/Support/ServiceTestHost.cs`)).toBe(false);
    expect(tree.exists(`${DIR}/src/Support/ApiTestHost.cs`)).toBe(false);
    expect(readJsonFile(tree, `${DIR}/package.json`).dependencies).toBeUndefined();
    expect(tree.readText('Directory.Packages.props')).not.toContain('Mvc.Testing');
  });

  it('lists its scripts in alphabetical order', async () => {
    const tree = await runSchematic('tests', {}, await initialized());

    const scripts = Object.keys(readJsonFile(tree, `${DIR}/package.json`).scripts);
    expect(scripts).toEqual([...scripts].sort());
  });

  it('refuses a second tests project', async () => {
    const tree = await runSchematic('tests', {}, await initialized());
    await expect(runSchematic('tests', {}, tree)).rejects.toThrow('already exists');
  });
});
