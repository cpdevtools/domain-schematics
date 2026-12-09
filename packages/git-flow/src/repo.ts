import { SchematicsException, type Tree } from '@angular-devkit/schematics';
import { commandName, readJsonIfExists } from '@cpdevtools/schematics-kit';
import { basename } from 'node:path';

/** A GitHub repo: `owner/name`. */
export interface RepoTarget {
  readonly owner: string;
  readonly name: string;
}

interface RootPackage {
  name?: string;
  repository?: string | { url?: string };
}

/**
 * The GitHub repo a workspace belongs to. The options win; then the root package.json's
 * `repository` (`https://github.com/acme/orders`, `git+https://...git`, `github:acme/orders`,
 * `acme/orders.git`); then, for the name only, the package name without its scope, and the folder.
 */
export function repoTarget(
  tree: Tree,
  options: { owner?: string; repo?: string },
  schematic: string,
  cwd = process.cwd(),
): RepoTarget {
  const pkg = readJsonIfExists<RootPackage>(tree, 'package.json');
  const fromRepository = parseRepository(
    typeof pkg?.repository === 'string' ? pkg.repository : pkg?.repository?.url,
  );
  const owner = options.owner ?? fromRepository?.owner;
  const name =
    options.repo ??
    fromRepository?.name ??
    (pkg?.name?.replace(/^@[^/]+\//, '') || undefined) ??
    basename(cwd);
  if (!owner) {
    throw new SchematicsException(
      `No GitHub owner: the root package.json has no repository. Give it: \`${commandName('git-flow-schematics')} ${schematic} --owner acme\`.`,
    );
  }
  return { owner, name };
}

/** `{ owner, name }` from a GitHub repository URL or shorthand, or `undefined`. */
export function parseRepository(value: string | undefined): RepoTarget | undefined {
  if (!value) return undefined;
  const match =
    /github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(value) ??
    /^(?:github:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?$/.exec(value);
  return match ? { owner: match[1], name: match[2] } : undefined;
}
