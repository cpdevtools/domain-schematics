import type { Tree } from '@angular-devkit/schematics';
import { emptyWorkspace, runSchematic } from '../../testing/workspace';

async function withLibraries(): Promise<Tree> {
  let tree = await runSchematic('init', { rootNamespace: 'Acme.Orders' }, emptyWorkspace());
  tree = await runSchematic('library', {}, tree);
  return runSchematic('library', { name: 'Integrations', packable: false }, tree);
}

function files(tree: Tree, dir: string): string[] {
  const found: string[] = [];
  tree.getDir(dir).visit((path) => found.push(path.slice(dir.length + 2)));
  return found.sort();
}

describe('domain', () => {
  it('creates the named layers, in any case and order, each kept by a .gitkeep', async () => {
    const tree = await runSchematic(
      'domain',
      { name: 'Catalog', layers: 'feature,Model, data' },
      await withLibraries(),
    );
    expect(files(tree, 'projects/Acme.Orders/src/Catalog')).toEqual([
      'Data/.gitkeep',
      'Feature/.gitkeep',
      'Model/.gitkeep',
    ]);
  });

  it('nests a dotted domain, and allows the parent once only nested domains are in it', async () => {
    let tree = await runSchematic(
      'domain',
      { name: 'ProductTypes.Wire', layers: 'Model,Feature' },
      await withLibraries(),
    );
    expect(tree.exists('projects/Acme.Orders/src/ProductTypes/Wire/Model/.gitkeep')).toBe(true);
    tree = await runSchematic('domain', { name: 'ProductTypes', layers: 'Feature,Provide' }, tree);
    expect(files(tree, 'projects/Acme.Orders/src/ProductTypes')).toEqual([
      'Feature/.gitkeep',
      'Provide/.gitkeep',
      'Wire/Feature/.gitkeep',
      'Wire/Model/.gitkeep',
    ]);
  });

  it('goes in a named library', async () => {
    const tree = await runSchematic(
      'domain',
      { name: 'Showroom', layers: 'Api', project: 'Integrations' },
      await withLibraries(),
    );
    expect(tree.exists('projects/Acme.Orders.Integrations/src/Showroom/Api/.gitkeep')).toBe(true);
  });

  it('needs layers, real layer and domain names, the project and a new domain', async () => {
    const tree = await runSchematic('domain', { name: 'Catalog', layers: 'Model' }, await withLibraries());
    await expect(runSchematic('domain', { name: 'Pricing' }, tree)).rejects.toThrow(
      '--layers Model,Data,Feature,Api,Provide',
    );
    await expect(runSchematic('domain', { name: 'Pricing', layers: 'Ui' }, tree)).rejects.toThrow(
      '"Ui" is not a layer',
    );
    await expect(runSchematic('domain', { name: 'pricing', layers: 'Model' }, tree)).rejects.toThrow(
      'is not a domain name',
    );
    await expect(
      runSchematic('domain', { name: 'Pricing.Model', layers: 'Model' }, tree),
    ).rejects.toThrow('has a layer name (Model)');
    await expect(
      runSchematic('domain', { name: 'Pricing', layers: 'Model', project: 'Other' }, tree),
    ).rejects.toThrow('dotnet-schematics library Other');
    await expect(runSchematic('domain', { name: 'Catalog', layers: 'Data' }, tree)).rejects.toThrow(
      'dotnet-schematics layer Catalog <Layer>',
    );
  });
});

describe('layer', () => {
  it('adds a layer to an existing domain', async () => {
    let tree = await runSchematic('domain', { name: 'Catalog', layers: 'Model' }, await withLibraries());
    tree = await runSchematic('layer', { domain: 'Catalog', name: 'provide' }, tree);
    expect(files(tree, 'projects/Acme.Orders/src/Catalog')).toEqual([
      'Model/.gitkeep',
      'Provide/.gitkeep',
    ]);
  });

  it('needs the domain, and a layer it does not have', async () => {
    const tree = await runSchematic('domain', { name: 'Catalog', layers: 'Model' }, await withLibraries());
    await expect(runSchematic('layer', { domain: 'Pricing', name: 'Model' }, tree)).rejects.toThrow(
      'dotnet-schematics domain Pricing --layers Model',
    );
    await expect(runSchematic('layer', { domain: 'Catalog', name: 'Model' }, tree)).rejects.toThrow(
      'already has a Model layer',
    );
  });
});
