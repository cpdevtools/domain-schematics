import { domainModules } from './index';

describe('domainModules', () => {
  it('tags each entry point and the folders below it with the domain and layer', () => {
    const modules = domainModules({ cart: ['ui', 'data'] }, 'packages', 2);
    expect(modules['packages/cart']).toEqual(['domain:cart', 'type:main']);
    expect(modules['packages/cart/data']).toEqual(['domain:cart', 'type:data']);
    // A sub-folder with its own index.ts is a module of its own for Sheriff.
    expect(modules['packages/cart/data/<sub-a>']).toEqual(['domain:cart', 'type:data']);
    expect(modules['packages/cart/ui/<sub-a>/<sub-b>']).toEqual(['domain:cart', 'type:ui']);
    expect(modules['packages/cart/ui/<sub-a>/<sub-b>/<sub-c>']).toBeUndefined();
  });

  it('names its placeholders with letters only, as Sheriff requires', () => {
    for (const key of Object.keys(domainModules({ cart: ['ui'] }, 'packages', 30))) {
      for (const placeholder of key.match(/<[^>]+>/g) ?? []) {
        expect(placeholder).toMatch(/^<[a-zA-Z-_]+>$/);
      }
    }
  });

  it('goes ten folders deep by default', () => {
    const modules = domainModules({ cart: ['ui'] });
    const deepest =
      'packages/cart/ui' +
      '/<sub-a>/<sub-b>/<sub-c>/<sub-d>/<sub-e>/<sub-f>/<sub-g>/<sub-h>/<sub-i>/<sub-j>';
    expect(modules[deepest]).toEqual(['domain:cart', 'type:ui']);
    expect(modules[deepest + '/<sub-k>']).toBeUndefined();
  });
});
