import type { Tree } from '@angular-devkit/schematics';
import { isMap, isScalar, parseDocument } from 'yaml';

/**
 * A plain version in a specifier: `^1.3.0`, `~1.3.0`, `1.3.0`, `1.3.0-alpha.2`, an action's `v7` or
 * `v6.1.0`. Ranges, protocols (`workspace:*`), tags (`latest`) and commit SHAs don't match.
 */
const PLAIN_VERSION = /^[\^~v]?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/;

interface Version {
  readonly numbers: readonly number[];
  readonly prerelease: readonly string[];
}

function parseVersion(specifier: string): Version | undefined {
  const match = PLAIN_VERSION.exec(specifier.trim());
  if (!match) return undefined;
  const [, major, minor, patch, prerelease] = match;
  return {
    numbers: [major, minor, patch].map((part) => Number(part ?? 0)),
    prerelease: prerelease ? prerelease.split('.') : [],
  };
}

/** Semver precedence of two prerelease identifiers: numbers below words, numbers by value. */
function compareIdentifiers(a: string, b: string): number {
  const aNumber = /^\d+$/.test(a);
  const bNumber = /^\d+$/.test(b);
  if (aNumber && bNumber) return Number(a) - Number(b);
  if (aNumber !== bNumber) return aNumber ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareVersions(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    const diff = a.numbers[i] - b.numbers[i];
    if (diff !== 0) return diff;
  }
  // A release is above its prereleases.
  if (!a.prerelease.length || !b.prerelease.length) {
    return b.prerelease.length - a.prerelease.length;
  }
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i++) {
    if (a.prerelease[i] === undefined) return -1;
    if (b.prerelease[i] === undefined) return 1;
    const diff = compareIdentifiers(a.prerelease[i], b.prerelease[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Whether `current` names an older version than `wanted`. Only plain versions compare (see
 * {@link PLAIN_VERSION}): a range, a protocol, a tag or a SHA is never older, so it is left alone.
 */
export function isOlder(current: unknown, wanted: string): boolean {
  if (typeof current !== 'string') return false;
  const from = parseVersion(current);
  const to = parseVersion(wanted);
  return !!from && !!to && compareVersions(from, to) < 0;
}

/** Whether `current` names `minimum` or a later version. Not a plain version: false. */
export function isAtLeast(current: unknown, minimum: string): boolean {
  if (typeof current !== 'string') return false;
  const from = parseVersion(current);
  const to = parseVersion(minimum);
  return !!from && !!to && compareVersions(from, to) >= 0;
}

/**
 * `existing` (an object, or nothing) with each entry `wanted` also has raised to the wanted
 * specifier when it names an older version. A newer one, or one that isn't a plain version, stays;
 * keys `wanted` has and `existing` lacks are not added.
 */
export function raiseOlder<T>(
  existing: unknown,
  wanted: Record<string, string>,
): Record<string, T> {
  const current = (existing ?? {}) as Record<string, T>;
  return Object.fromEntries(
    Object.entries(current).map(([key, value]) =>
      key in wanted && isOlder(value, wanted[key]) ? [key, wanted[key] as T] : [key, value],
    ),
  );
}

/**
 * Raises older entries of an existing `.publish/deps.yml`, section by section, as
 * {@link raiseOlder} does: comments, order and quoting stay. Missing entries are not added: a
 * dependency the file doesn't list isn't pinned, on purpose.
 */
export function raiseDepsFile(
  tree: Tree,
  path: string,
  sections: Record<string, Record<string, string>>,
): void {
  if (!tree.exists(path)) return;
  const text = tree.readText(path);
  const doc = parseDocument(text);
  for (const [section, wanted] of Object.entries(sections)) {
    const map = doc.get(section);
    if (!isMap(map)) continue;
    for (const pair of map.items) {
      const key = isScalar(pair.key) ? String(pair.key.value) : String(pair.key);
      if (!(key in wanted) || !isScalar(pair.value)) continue;
      if (isOlder(pair.value.value, wanted[key])) pair.value.value = wanted[key];
    }
  }
  const raised = doc.toString();
  if (raised !== text) tree.overwrite(path, raised);
}
