import { SchematicsException, type Tree } from '@angular-devkit/schematics';
import { readJsonIfExists } from '@cpdevtools/schematics-kit';

/** The `dotnetDomains` block of the root `package.json`, written by `init`. */
export interface DotnetDomainsConfig {
  /**
   * The namespace every project starts with: `Acme.Orders`. The library is `Acme.Orders`, the
   * service `Acme.Orders.Api`, the tests `Acme.Orders.Tests`.
   */
  readonly rootNamespace: string;
  /** The folder holding the projects (`projects`): `projects/<Project>/src/<Project>.csproj`. */
  readonly projects: string;
  /** The target framework every project shares (`net11.0`), set in `Directory.Build.props`. */
  readonly framework: string;
}

/** The key under which the config sits in the root `package.json`. */
export const CONFIG_KEY = 'dotnetDomains';

export const DEFAULT_CONFIG: Omit<DotnetDomainsConfig, 'rootNamespace'> = {
  projects: 'projects',
  framework: 'net11.0',
};

/** The namespace segment of the service project under the root namespace. */
export const SERVICE_SEGMENT = 'Api';

/** Reads the workspace config from the root `package.json`. Throws, naming `init`, when there is none. */
export function workspace(tree: Tree): DotnetDomainsConfig {
  const root = readJsonIfExists<Record<string, unknown>>(tree, 'package.json') ?? {};
  const config = root[CONFIG_KEY] as Partial<DotnetDomainsConfig> | undefined;
  if (!config?.rootNamespace) {
    throw new SchematicsException(
      `No "${CONFIG_KEY}" config in the root package.json. Run \`dotnet-schematics init\` first.`,
    );
  }
  return { ...DEFAULT_CONFIG, ...config, rootNamespace: config.rootNamespace };
}

/** A C# namespace: dotted PascalCase identifiers (`Acme.Orders`). */
export function isNamespace(value: string): boolean {
  return /^[A-Z_][A-Za-z0-9_]*(\.[A-Z_][A-Za-z0-9_]*)*$/.test(value);
}

/**
 * The longest dotted prefix the given project names share (`Acme.Orders` for `Acme.Orders`,
 * `Acme.Orders.Api` and `Acme.Orders.Tests`), or `undefined` when they share none.
 */
export function commonNamespace(names: readonly string[]): string | undefined {
  if (names.length === 0) return undefined;
  const split = names.map((n) => n.split('.'));
  const common: string[] = [];
  for (let i = 0; i < split[0].length; i++) {
    const segment = split[0][i];
    if (split.every((s) => s[i] === segment)) common.push(segment);
    else break;
  }
  return common.length > 0 ? common.join('.') : undefined;
}
