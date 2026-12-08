import { commonNamespace, projectPackageName } from './workspace';

describe('workspace', () => {
  it('names a project package from the root scope and the project without its first segment', () => {
    expect(projectPackageName('@idealsupply/webservice-products', 'IdealSupply.Products')).toBe(
      '@idealsupply/products',
    );
    expect(
      projectPackageName('@idealsupply/webservice-products', 'IdealSupply.Products.Integrations'),
    ).toBe('@idealsupply/products-integrations');
    expect(projectPackageName('acme-orders', 'Acme.Orders.Api')).toBe('orders-api');
    expect(projectPackageName(undefined, 'Orders')).toBe('orders');
    expect(projectPackageName('@acme/x', 'Acme.ProductTypes')).toBe('@acme/product-types');
  });

  it('finds the namespace project names share', () => {
    expect(commonNamespace(['Acme.Orders', 'Acme.Orders.Api', 'Acme.Orders.Tests'])).toBe(
      'Acme.Orders',
    );
    expect(commonNamespace(['Acme.Orders.Api'])).toBe('Acme.Orders.Api');
    expect(commonNamespace(['Acme.Orders', 'Other.Thing'])).toBeUndefined();
  });
});
