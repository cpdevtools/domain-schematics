import type { Tree } from '@angular-devkit/schematics';
import { emptyWorkspace, runSchematic } from '../testing/workspace';

const SRC = 'projects/Acme.Orders/src';

async function withCatalog(layers = 'Model,Feature,Api'): Promise<Tree> {
  let tree = await runSchematic('init', { rootNamespace: 'Acme.Orders' }, emptyWorkspace());
  tree = await runSchematic('library', {}, tree);
  tree = await runSchematic('library', { name: 'Integrations', packable: false }, tree);
  return runSchematic('domain', { name: 'Catalog', layers }, tree);
}

describe('model', () => {
  it('writes a record in the Model layer and drops its .gitkeep', async () => {
    const tree = await runSchematic('model', { domain: 'Catalog', name: 'Product' }, await withCatalog());
    expect(tree.readText(`${SRC}/Catalog/Model/Product.cs`)).toBe(
      'namespace Acme.Orders.Catalog.Model;\n\npublic record Product { }\n',
    );
    expect(tree.exists(`${SRC}/Catalog/Model/.gitkeep`)).toBe(false);
    expect(tree.exists(`${SRC}/Catalog/Feature/.gitkeep`)).toBe(true);
  });

  it('goes in a nested domain of a named library', async () => {
    let tree = await withCatalog();
    tree = await runSchematic(
      'domain',
      { name: 'Showroom.Floor', layers: 'Model', project: 'Integrations' },
      tree,
    );
    tree = await runSchematic(
      'model',
      { domain: 'Showroom.Floor', name: 'FloorItem', project: 'Integrations' },
      tree,
    );
    expect(
      tree.readText('projects/Acme.Orders.Integrations/src/Showroom/Floor/Model/FloorItem.cs'),
    ).toContain('namespace Acme.Orders.Integrations.Showroom.Floor.Model;');
  });

  it('refuses a missing domain, a missing layer without a terminal, a bad name and an existing file', async () => {
    let tree = await withCatalog('Feature');
    await expect(runSchematic('model', { domain: 'Pricing', name: 'Price' }, tree)).rejects.toThrow(
      'dotnet-schematics domain Pricing --layers Model',
    );
    await expect(runSchematic('model', { domain: 'Catalog', name: 'Product' }, tree)).rejects.toThrow(
      'Add it first: `dotnet-schematics layer Catalog Model`',
    );
    tree = await runSchematic('layer', { domain: 'Catalog', name: 'Model' }, tree);
    await expect(runSchematic('model', { domain: 'Catalog', name: 'product' }, tree)).rejects.toThrow(
      'is not a type name',
    );
    tree = await runSchematic('model', { domain: 'Catalog', name: 'Product' }, tree);
    await expect(runSchematic('model', { domain: 'Catalog', name: 'Product' }, tree)).rejects.toThrow(
      'already exists',
    );
  });
});

describe('service-class', () => {
  it('writes a scoped service, or the lifetime asked for', async () => {
    let tree = await runSchematic(
      'service-class',
      { domain: 'Catalog', name: 'ProductService' },
      await withCatalog(),
    );
    expect(tree.readText(`${SRC}/Catalog/Feature/ProductService.cs`)).toBe(
      'using Injectio.Attributes;\n\nnamespace Acme.Orders.Catalog.Feature;\n\n[RegisterScoped]\npublic class ProductService { }\n',
    );
    tree = await runSchematic(
      'service-class',
      { domain: 'Catalog', name: 'ProductCache', lifetime: 'singleton' },
      tree,
    );
    expect(tree.readText(`${SRC}/Catalog/Feature/ProductCache.cs`)).toContain('[RegisterSingleton]');
  });
});

describe('endpoint', () => {
  it('writes the endpoints with a route group named after them', async () => {
    const tree = await runSchematic(
      'endpoint',
      { domain: 'Catalog', name: 'ProductPromotion' },
      await withCatalog(),
    );
    const text = tree.readText(`${SRC}/Catalog/Api/ProductPromotionEndpoints.cs`);
    expect(text).toContain('namespace Acme.Orders.Catalog.Api;');
    expect(text).toContain(
      'public static IEndpointRouteBuilder MapProductPromotionEndpoints(this IEndpointRouteBuilder endpoints)',
    );
    expect(text).toContain('endpoints.MapGroup("/product-promotion").WithTags("Product Promotion");');
    expect(tree.exists(`${SRC}/Catalog/Api/Requests`)).toBe(false);
  });

  it('takes a route, a name ending in Endpoints, and writes the request when asked', async () => {
    const tree = await runSchematic(
      'endpoint',
      { domain: 'Catalog', name: 'ProductEndpoints', route: 'products', request: true },
      await withCatalog(),
    );
    expect(tree.readText(`${SRC}/Catalog/Api/ProductEndpoints.cs`)).toContain(
      'MapGroup("/products")',
    );
    expect(tree.readText(`${SRC}/Catalog/Api/Requests/ProductRequest.cs`)).toBe(
      'namespace Acme.Orders.Catalog.Api.Requests;\n\npublic record ProductRequest { }\n',
    );
  });
});
