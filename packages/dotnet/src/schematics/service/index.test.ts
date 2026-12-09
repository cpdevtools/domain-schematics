import type { Tree } from '@angular-devkit/schematics';
import { emptyWorkspace, readJsonFile, runSchematic } from '../../testing/workspace';

const DIR = 'projects/Acme.Orders.Api';

async function initialized(framework?: string): Promise<Tree> {
  return runSchematic(
    'init',
    { rootNamespace: 'Acme.Orders', ...(framework ? { framework } : {}) },
    emptyWorkspace(),
  );
}

describe('service', () => {
  it('creates the service on the root library', async () => {
    const tree = await runSchematic('service', {}, await runSchematic('library', {}, await initialized()));

    const csproj = tree.readText(`${DIR}/src/Acme.Orders.Api.csproj`);
    expect(csproj).toContain('<Project Sdk="Microsoft.NET.Sdk.Web">');
    expect(csproj).toContain('<IsPackable>false</IsPackable>');
    expect(csproj).toContain('<PackageReference Include="Microsoft.AspNetCore.OpenApi" />');
    expect(csproj).toContain(
      '<ProjectReference Include="..\\..\\Acme.Orders\\src\\Acme.Orders.csproj" />',
    );

    const program = tree.readText(`${DIR}/src/Program.cs`);
    expect(program).toContain('options.ValidateOnBuild = true;');
    expect(program).toContain(
      'builder.Services.AddValidation();\n\n// The library\'s services: every class marked [RegisterScoped] etc. Injectio writes this method\n// at build time.\nbuilder.Services.AddAcmeOrders();\n\nvar app = builder.Build();',
    );
    expect(program).toContain('app.MapOpenApi();');

    const nsdepcop = tree.readText(`${DIR}/src/config.nsdepcop`);
    expect(nsdepcop).toContain(
      String.raw`<Disallowed From="Acme.Orders.Api.*" To="/^Acme\.Orders\.(?!Api(\.|$)).+\.Data(\..+)?$/" />`,
    );
    expect(nsdepcop).toContain(
      String.raw`<Disallowed From="." To="/^Acme\.Orders\.(?!Api(\.|$)).+\.Data(\..+)?$/" />`,
    );

    expect(readJsonFile(tree, `${DIR}/src/appsettings.json`).AllowedHosts).toBe('*');
    expect(readJsonFile(tree, `${DIR}/package.json`)).toMatchObject({
      name: 'orders-api',
      scripts: { start: 'dotnet run --project src/' },
    });
    expect(tree.readText('Directory.Packages.props')).toContain(
      '<PackageVersion Include="Microsoft.AspNetCore.OpenApi" Version="11.0.1" />',
    );
  });

  it("depends on the root library's package, so pnpm builds the library first", async () => {
    const tree = await runSchematic('service', {}, await runSchematic('library', {}, await initialized()));

    expect(readJsonFile(tree, `${DIR}/package.json`).dependencies).toEqual({
      orders: 'workspace:*',
    });
  });

  it('lists its scripts in alphabetical order', async () => {
    const tree = await runSchematic('service', {}, await initialized());

    const scripts = Object.keys(readJsonFile(tree, `${DIR}/package.json`).scripts);
    expect(scripts).toEqual([...scripts].sort());
  });

  it('creates it without a library, with the OpenAPI version of the framework', async () => {
    const tree = await runSchematic('service', {}, await initialized('net10.0'));
    expect(tree.readText(`${DIR}/src/Acme.Orders.Api.csproj`)).not.toContain('ProjectReference');
    expect(tree.readText(`${DIR}/src/Program.cs`)).toContain(
      'builder.Services.AddValidation();\n\nvar app = builder.Build();',
    );
    expect(tree.readText('Directory.Packages.props')).toContain(
      '<PackageVersion Include="Microsoft.AspNetCore.OpenApi" Version="10.0.16" />',
    );
    expect(readJsonFile(tree, `${DIR}/package.json`).dependencies).toBeUndefined();
  });

  it('refuses a second service and a framework it has no OpenAPI version for', async () => {
    const tree = await runSchematic('service', {}, await initialized());
    await expect(runSchematic('service', {}, tree)).rejects.toThrow('already exists');
    await expect(runSchematic('service', {}, await initialized('net9.0'))).rejects.toThrow(
      'No Microsoft.AspNetCore.OpenApi version known for net9.0',
    );
  });
});
