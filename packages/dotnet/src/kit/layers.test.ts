import { LAYERS, layerMayUse, layerPattern, layerRules, layersDisallowed } from './layers';

function regex(pattern: string): RegExp {
  return new RegExp(pattern.slice(1, -1));
}

describe('layers', () => {
  it('follow the layer table', () => {
    expect(layersDisallowed('Model')).toEqual(['Data', 'Feature', 'Api', 'Provide']);
    expect(layersDisallowed('Data')).toEqual(['Feature', 'Api', 'Provide']);
    expect(layersDisallowed('Feature')).toEqual(['Api', 'Provide']);
    expect(layersDisallowed('Api')).toEqual(['Data', 'Provide']);
    expect(layersDisallowed('Provide')).toEqual([]);
    for (const layer of LAYERS) expect(layerMayUse(layer, layer)).toBe(true);
  });

  it('match a layer at any depth under the root, but not the service or other namespaces', () => {
    const model = regex(layerPattern('Acme.Orders', ['Model'], 'Api'));
    expect(model.test('Acme.Orders.Catalog.Model')).toBe(true);
    expect(model.test('Acme.Orders.Catalog.Model.Prices')).toBe(true);
    expect(model.test('Acme.Orders.ProductTypes.Wire.Model')).toBe(true);
    expect(model.test('Acme.Orders.Integrations.Showroom.Model')).toBe(true);
    // Not a layer: the root itself, a segment that only starts with the name, the service.
    expect(model.test('Acme.Orders.Model')).toBe(false);
    expect(model.test('Acme.Orders.Catalog.ModelBuilder')).toBe(false);
    expect(model.test('Acme.Orders.Api.Catalog.Model')).toBe(false);
    expect(model.test('Acme.OrdersX.Catalog.Model')).toBe(false);

    const data = regex(layerPattern('Acme.Orders', ['Data', 'Provide'], 'Api'));
    expect(data.test('Acme.Orders.Shared.Data')).toBe(true);
    expect(data.test('Acme.Orders.Shared.Provide')).toBe(true);
    expect(data.test('System.Data')).toBe(false);
    expect(data.test('LinqToDB.Data')).toBe(false);
    // An Api domain is still a domain; only the service segment right under the root is left out.
    expect(regex(layerPattern('Acme.Orders', ['Model'], 'Api')).test('Acme.Orders.Api')).toBe(false);
  });

  it('write one Disallowed rule per layer that may not use something', () => {
    const rules = layerRules('Acme.Orders', 'Api');
    expect(rules).toHaveLength(4);
    expect(rules[0]).toBe(
      String.raw`<Disallowed From="/^Acme\.Orders\.(?!Api(\.|$)).+\.Model(\..+)?$/" To="/^Acme\.Orders\.(?!Api(\.|$)).+\.(Data|Feature|Api|Provide)(\..+)?$/" />`,
    );
  });
});
