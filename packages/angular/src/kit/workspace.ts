import { SchematicsException, type Tree } from '@angular-devkit/schematics';
import { readJson } from '@cpdevtools/schematics-kit';

/** The `domainPackages` block of the root `package.json`, written by `ng add`. */
export interface DomainPackagesConfig {
  /**
   * What every package name starts with, up to the domain or library name: `@scope/` or
   * `@scope/product-`. A domain `cart` is the package `<scope>cart`.
   */
  readonly scope: string;
  /** The selector prefix of the workspace's components and directives. */
  readonly prefix: string;
  /** The folder holding the apps (`apps`, or nested: `src/apps`). */
  readonly apps: string;
  /** The folder holding the domain packages (`packages`, or nested: `src/packages`). */
  readonly packages: string;
  /** The folder holding the simple libraries (`libs`, or nested: `src/libs`). */
  readonly libs: string;
  /** Sheriff's config file, relative to the root (`sheriff.config.ts`). */
  readonly sheriffConfig: string;
}

/** The key under which the config sits in the root `package.json`. */
export const CONFIG_KEY = 'domainPackages';

export const DEFAULT_CONFIG: Omit<DomainPackagesConfig, 'scope' | 'prefix'> = {
  apps: 'apps',
  packages: 'packages',
  libs: 'libs',
  sheriffConfig: 'sheriff.config.ts',
};

/** The workspace as the schematics see it: its config and the paths derived from it. */
export interface Workspace extends DomainPackagesConfig {
  /** The root `package.json` as parsed. */
  readonly rootPackageJson: Record<string, unknown>;
}

/**
 * Reads the workspace config from the root `package.json`. Throws, naming `ng add`, when the
 * workspace has none.
 */
export function workspace(tree: Tree): Workspace {
  const rootPackageJson = readJson<Record<string, unknown>>(tree, 'package.json');
  const config = rootPackageJson[CONFIG_KEY] as Partial<DomainPackagesConfig> | undefined;
  if (!config?.scope) {
    throw new SchematicsException(
      `No "${CONFIG_KEY}" config in the root package.json. Run \`ng add @cpdevtools/angular-schematics\` first.`,
    );
  }
  const merged = { ...DEFAULT_CONFIG, prefix: 'app', ...config };
  return {
    ...merged,
    scope: config.scope,
    apps: normalizeFolder(merged.apps),
    packages: normalizeFolder(merged.packages),
    libs: normalizeFolder(merged.libs),
    rootPackageJson,
  };
}

/**
 * A folder as the config names it (`src/packages/`, `./libs`), as the schematics use it: relative
 * to the root, `/`-separated, without a leading `./` or a trailing slash.
 */
export function normalizeFolder(folder: string): string {
  return folder
    .replace(/\\/g, '/')
    .replace(/^(\.?\/)+/, '')
    .replace(/\/+$/, '');
}

/** Whether a path relative to the root is inside a folder (at any depth), the folder normalized. */
export function isInFolder(path: string, folder: string): boolean {
  const dir = normalizeFolder(folder);
  return dir !== '' && path.startsWith(`${dir}/`);
}

/** The package name of a domain or a simple library. */
export function packageName(ws: DomainPackagesConfig, name: string): string {
  return `${ws.scope}${name}`;
}

/** The domain or library name of a package name under the workspace scope, or `undefined`. */
export function nameOfPackage(ws: DomainPackagesConfig, pkg: string): string | undefined {
  return pkg.startsWith(ws.scope) && pkg.length > ws.scope.length
    ? pkg.slice(ws.scope.length)
    : undefined;
}

/** `packages/<domain>` */
export function domainDir(ws: DomainPackagesConfig, domain: string): string {
  return `${ws.packages}/${domain}`;
}

/** `libs/<name>` */
export function libDir(ws: DomainPackagesConfig, name: string): string {
  return `${ws.libs}/${name}`;
}

/** The entry-point import of a layer: `<scope><domain>/<layer>`. */
export function entryPoint(ws: DomainPackagesConfig, domain: string, layer?: string): string {
  return layer ? `${packageName(ws, domain)}/${layer}` : packageName(ws, domain);
}
