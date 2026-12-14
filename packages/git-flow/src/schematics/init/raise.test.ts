import { isAtLeast, isOlder, raiseOlder } from './raise';

describe('isOlder', () => {
  it.each([
    ['^1.3.0', '^1.4.0'],
    ['1.3.0', '^1.3.1'],
    ['~0.14.13', '^0.15.0'],
    ['v6', 'v7'],
    ['v6.4.0', 'v7'],
    ['1.0.0-alpha.2', '1.0.0-alpha.10'],
    ['1.0.0-alpha.9', '1.0.0-beta.0'],
    ['1.0.0-rc.1', '1.0.0'],
    ['1.0.0-alpha', '1.0.0-alpha.1'],
  ])('IsOlder_%s_IsOlderThan_%s', (current, wanted) => {
    expect(isOlder(current, wanted)).toBe(true);
  });

  it.each([
    ['^1.4.0', '^1.4.0'],
    ['^2.0.0', '^1.4.0'],
    ['v7', 'v7.0.0'],
    ['1.0.0', '1.0.0-rc.1'],
    ['workspace:*', '^1.4.0'],
    ['catalog:', '^1.4.0'],
    ['>=1.0.0', '^1.4.0'],
    ['latest', '^1.4.0'],
    ['0123456789abcdef0123456789abcdef01234567', 'v7'],
  ])('IsOlder_%s_IsNotOlderThan_%s', (current, wanted) => {
    expect(isOlder(current, wanted)).toBe(false);
  });

  it('IsOlder_NotAString_IsFalse', () => {
    expect(isOlder(undefined, '^1.0.0')).toBe(false);
  });
});

describe('isAtLeast', () => {
  it.each([
    ['^15.5.0', '14.0.0', true],
    ['14.0.0', '14.0.0', true],
    ['^13.0.0', '14.0.0', false],
    ['github:acme/syncpack#v13', '14.0.0', false],
    [undefined, '14.0.0', false],
  ])('IsAtLeast_%s_%s_Is%s', (current, minimum, expected) => {
    expect(isAtLeast(current, minimum)).toBe(expected);
  });
});

describe('raiseOlder', () => {
  it('RaiseOlder_MixedEntries_RaisesOnlyOlderOnesAndAddsNothing', () => {
    expect(
      raiseOlder(
        { a: '^1.0.0', b: '^3.0.0', c: 'workspace:*', d: '^0.1.0' },
        {
          a: '^2.0.0',
          b: '^2.0.0',
          c: '^2.0.0',
          e: '^1.0.0',
        },
      ),
    ).toEqual({ a: '^2.0.0', b: '^3.0.0', c: 'workspace:*', d: '^0.1.0' });
  });

  it('RaiseOlder_Nothing_IsEmpty', () => {
    expect(raiseOlder(undefined, { a: '^1.0.0' })).toEqual({});
  });
});
