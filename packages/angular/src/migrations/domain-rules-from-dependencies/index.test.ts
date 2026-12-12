import type { Tree } from '@angular-devkit/schematics';
import { domain } from '../../schematics/domain';
import { fakeWorkspace, readJsonFile, run } from '../../testing/workspace';
import { domainRulesFromDependencies } from './index';

/** A workspace whose sheriff.config.ts is as the schematics wrote it before 0.1.2-alpha.31. */
async function legacyWorkspace(uses: string): Promise<Tree> {
  let tree = await fakeWorkspace();
  tree = await run(domain({ name: 'common', layers: 'ui,model', shared: true }), tree);
  tree = await run(domain({ name: 'products', layers: 'data,model', deps: 'common' }), tree);
  tree = await run(domain({ name: 'cart', layers: 'data,model' }), tree);
  const current = tree.readText('sheriff.config.ts');
  const legacy = current
    .replace(
      '/** Shared domains: any domain may depend on them; a shared domain depends on shared domains only. */',
      '/** Shared domains: any domain may use them; a shared domain uses another only through `uses`. */',
    )
    .replace(
      "const shared: string[] = ['common'];",
      "const shared: string[] = ['common'];\n\n" +
        '/** The domains each domain may use besides itself, the shared ones and simple libraries; one way only. */\n' +
        `const uses: Record<string, readonly string[]> = ${uses};`,
    )
    .replace(
      "...domainRules(domains, shared, 'packages'),",
      '...allowLegacy(domainRules(domains, shared, uses)),',
    );
  expect(legacy).toContain('const uses');
  tree.overwrite('sheriff.config.ts', legacy);
  return tree;
}

describe('domain-rules-from-dependencies', () => {
  it('adds the dependencies the uses table had, then takes the table out', async () => {
    let tree = await legacyWorkspace("{ cart: ['products'], products: ['common'] }");
    expect(
      readJsonFile(tree, 'packages/cart/package.json').dependencies?.['@acme/products'],
    ).toBeUndefined();

    tree = await run(domainRulesFromDependencies(), tree);

    const sheriff = tree.readText('sheriff.config.ts');
    expect(sheriff).not.toContain('const uses');
    expect(sheriff).not.toContain('one way only');
    // The constants either side keep the blank line between them.
    expect(sheriff).toMatch(/const shared: string\[\] = \['common'\];\n\nexport const config/);
    expect(sheriff).toContain("...allowLegacy(domainRules(domains, shared, 'packages')),");
    expect(sheriff).toContain('a shared domain depends on shared domains only');
    expect(readJsonFile(tree, 'packages/cart/package.json').dependencies['@acme/products']).toBe(
      'workspace:*',
    );
    expect(readJsonFile(tree, 'packages/products/package.json').dependencies['@acme/common']).toBe(
      'workspace:*',
    );
    expect(
      readJsonFile(tree, 'packages/cart/tsconfig.spec.json').compilerOptions.paths[
        '@acme/products/*'
      ],
    ).toEqual(['../../packages/products/*/index.ts']);
  });

  it('changes nothing in a workspace that has no uses table', async () => {
    let tree = await fakeWorkspace();
    tree = await run(domain({ name: 'cart', layers: 'data,model' }), tree);
    const before = tree.readText('sheriff.config.ts');
    tree = await run(domainRulesFromDependencies(), tree);
    expect(tree.readText('sheriff.config.ts')).toBe(before);
  });
});
