import { HostTree } from '@angular-devkit/schematics';
import { parse } from 'yaml';
import { addMissing, ensureReleaseAgeExclude, RELEASE_AGE_EXCLUDE } from './index';

describe('helpers for collections building on init', () => {
  it('AddMissing_ExistingKeys_KeepsThemAndAddsTheOtherDefaults', () => {
    expect(addMissing({ build: 'mine' }, { build: 'theirs', test: 'vitest' })).toEqual({
      build: 'mine',
      test: 'vitest',
    });
    expect(addMissing(undefined, { test: 'vitest' })).toEqual({ test: 'vitest' });
  });

  it('EnsureReleaseAgeExclude_DefaultAndGivenNames_AddsTheToolchainThenTheNames', () => {
    const tree = new HostTree();
    ensureReleaseAgeExclude(tree);
    expect(parse(tree.readText('pnpm-workspace.yaml')).minimumReleaseAgeExclude).toEqual(
      RELEASE_AGE_EXCLUDE,
    );

    ensureReleaseAgeExclude(tree, [...RELEASE_AGE_EXCLUDE, '@acme/tool']);
    expect(parse(tree.readText('pnpm-workspace.yaml')).minimumReleaseAgeExclude).toEqual([
      ...RELEASE_AGE_EXCLUDE,
      '@acme/tool',
    ]);
  });
});
