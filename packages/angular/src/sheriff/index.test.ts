import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { domainModules, domainRules } from './index';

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

describe('domainRules', () => {
  let root: string;

  /** Writes `<root>/src/domains/<domain>/package.json` for each domain, with its dependencies. */
  function workspace(deps: Record<string, string[]>, peers: Record<string, string[]> = {}): void {
    for (const [domain, uses] of Object.entries(deps)) {
      mkdirSync(join(root, 'src/domains', domain), { recursive: true });
      const manifest = {
        name: `@acme/${domain}`,
        dependencies: Object.fromEntries(
          [...uses, 'rxjs'].map((d) => [d === 'rxjs' ? d : `@acme/${d}`, '*']),
        ),
        peerDependencies: Object.fromEntries((peers[domain] ?? []).map((d) => [`@acme/${d}`, '*'])),
      };
      writeFileSync(join(root, 'src/domains', domain, 'package.json'), JSON.stringify(manifest));
    }
  }

  /** Whether a module of `from` (in its data layer) may import `to`, as Sheriff asks it. */
  function allows(
    rules: ReturnType<typeof domainRules>,
    from: string,
    to: string,
    fromModulePath = join(root, 'src/domains', from, 'data'),
  ): boolean {
    return rules[`domain:${from}`]({
      from: `domain:${from}`,
      to,
      toTags: [to],
      fromFilePath: join(fromModulePath, 'index.ts'),
      fromModulePath,
    });
  }

  const domains = { common: ['ui'], shell: ['ui'], products: ['data'], cart: ['data'] };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'domain-rules-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('allows the domains a package.json depends on, and no others', () => {
    workspace({ common: [], shell: ['common'], products: ['common'], cart: ['products'] });
    const rules = domainRules(domains, ['common', 'shell'], 'src/domains');
    expect(allows(rules, 'cart', 'domain:products')).toBe(true);
    expect(allows(rules, 'products', 'domain:common')).toBe(true);
    // Not a dependency: a shared domain is no exception.
    expect(allows(rules, 'cart', 'domain:common')).toBe(false);
    expect(allows(rules, 'products', 'domain:cart')).toBe(false);
  });

  it('allows itself, simple libraries and peer dependencies, and leaves layer tags to the layer rule', () => {
    workspace({ common: [], shell: [], products: [], cart: [] }, { cart: ['products'] });
    const rules = domainRules(domains, ['common', 'shell'], 'src/domains');
    expect(allows(rules, 'cart', 'domain:cart')).toBe(true);
    expect(allows(rules, 'cart', 'type:lib')).toBe(true);
    expect(allows(rules, 'cart', 'domain:products')).toBe(true);
    expect(allows(rules, 'cart', 'type:data')).toBe(false);
  });

  it('never lets a shared domain use a business domain, even when its package.json lists it', () => {
    workspace({ common: [], shell: ['common', 'products'], products: [], cart: [] });
    const rules = domainRules(domains, ['common', 'shell'], 'src/domains');
    expect(allows(rules, 'shell', 'domain:common')).toBe(true);
    expect(allows(rules, 'shell', 'domain:products')).toBe(false);
  });

  it('finds the package.json files from the module path, wherever ESLint runs', () => {
    workspace({ common: [], shell: [], products: [], cart: ['products'] });
    const rules = domainRules(domains, ['common', 'shell'], './src/domains/');
    const deep = join(root, 'src/domains/cart/data/stores/carts');
    expect(allows(rules, 'cart', 'domain:products', deep)).toBe(true);
    expect(allows(rules, 'cart', 'domain:products', join(root, 'src/domains/cart'))).toBe(true);
  });

  it('fails with the cycle named when domains depend on each other', () => {
    workspace({ common: [], shell: [], products: ['cart'], cart: ['products'] });
    const rules = domainRules(domains, ['common', 'shell'], 'src/domains');
    expect(() => allows(rules, 'cart', 'domain:products')).toThrow(
      /cycle: (products → cart → products|cart → products → cart)/,
    );
  });

  it('refuses the old uses table with the way to update', () => {
    expect(() => domainRules(domains, [], { cart: ['products'] } as unknown as string)).toThrow(
      /not a `uses` table.*ng update/,
    );
  });
});
