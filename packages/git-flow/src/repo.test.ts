import { parseRepository, repoTarget } from './repo';
import { emptyTree, workspace } from './testing/workspace';

describe('parseRepository', () => {
  it.each([
    'https://github.com/acme/orders',
    'https://github.com/acme/orders.git',
    'git+https://github.com/acme/orders.git',
    'git@github.com:acme/orders.git',
    'github:acme/orders',
    'acme/orders.git',
  ])('reads %s', (value) => {
    expect(parseRepository(value)).toEqual({ owner: 'acme', name: 'orders' });
  });

  it('reads nothing from something else', () => {
    expect(parseRepository('https://gitlab.com/acme/group/orders')).toBeUndefined();
    expect(parseRepository(undefined)).toBeUndefined();
  });
});

describe('repoTarget', () => {
  it('takes the options first', () => {
    const tree = workspace({ name: '@acme/x', repository: 'https://github.com/acme/y' });
    expect(repoTarget(tree, { owner: 'other', repo: 'z' }, 'init')).toEqual({
      owner: 'other',
      name: 'z',
    });
  });

  it('takes owner and name from the repository', () => {
    const tree = workspace({ repository: { url: 'git+https://github.com/acme/orders.git' } });
    expect(repoTarget(tree, {}, 'init')).toEqual({ owner: 'acme', name: 'orders' });
  });

  it('takes the name from the package name, then the folder', () => {
    expect(repoTarget(workspace({ name: '@acme/orders' }), { owner: 'acme' }, 'init').name).toBe(
      'orders',
    );
    expect(repoTarget(emptyTree(), { owner: 'acme' }, 'init', '/work/billing').name).toBe(
      'billing',
    );
  });

  it('refuses without an owner, naming the option', () => {
    expect(() => repoTarget(emptyTree(), {}, 'github')).toThrow(/github --owner acme/);
  });
});
