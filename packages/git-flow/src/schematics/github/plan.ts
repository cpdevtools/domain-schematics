import { SchematicsException } from '@angular-devkit/schematics';
import { commandName } from '@cpdevtools/schematics-kit';
import { parseRepository, type RepoTarget } from '../../repo';
import type { Exec } from './exec';

/** One change to make, as the command that makes it. */
export interface Step {
  /** What it does, for the log: `Create acme/orders (private)`. */
  readonly description: string;
  readonly command: 'gh' | 'git';
  readonly args: readonly string[];
  /** stdin: a request body for `gh api --input -`. */
  readonly input?: string;
  /** A failure is reported and the rest still run: a setting the account or plan may not allow. */
  readonly optional?: boolean;
}

export interface Plan {
  readonly steps: readonly Step[];
  /** What it can't do yet, and what to do about it. */
  readonly notes: readonly string[];
}

export type Visibility = 'private' | 'internal' | 'public';

/** The ruleset that keeps the release lines from being deleted. */
export const RULESET_NAME = 'Protect release lines from deletion';

/**
 * The branches the ruleset covers, as ref patterns under `refs/heads/`: `main`, the maintenance
 * lines (`v0`, `v1`, `v3.0`) and their release branches. A ruleset's `*` stops at `/`, so a
 * development branch (`feature/x`) and its `release/feature/x` stay out, and cleanup can still
 * delete them. Not every branch without a `/`: work branches are often named that way too
 * (`Showroom-Fix`), and they would become undeletable.
 */
export const RELEASE_LINE_PATTERNS = ['main', 'v*', 'release/main', 'release/v*'];

export function rulesetBody(): Record<string, unknown> {
  return {
    name: RULESET_NAME,
    target: 'branch',
    enforcement: 'active',
    conditions: {
      ref_name: { include: RELEASE_LINE_PATTERNS.map((p) => `refs/heads/${p}`), exclude: [] },
    },
    rules: [{ type: 'deletion' }],
    bypass_actors: [],
  };
}

interface RepoInfo {
  default_branch?: string;
}

interface WorkflowPermissions {
  default_workflow_permissions?: string;
  can_approve_pull_request_reviews?: boolean;
}

/**
 * What it takes to put the repo on GitHub as git-flow needs it, read from GitHub and the local
 * clone without changing either:
 *
 * - the repo, created when it doesn't exist;
 * - `origin` and `main`: the remote added when missing, `main` pushed when GitHub doesn't have it,
 *   and made the default branch;
 * - Actions: write permissions and allowed to create pull requests (Create Release PR needs both);
 * - the ruleset that protects `main`, the maintenance lines (`v1`, ...) and their release
 *   branches from deletion.
 *
 * What is already in place is left as it is.
 */
export async function planGitHub(
  { owner, name }: RepoTarget,
  visibility: Visibility,
  exec: Exec,
): Promise<Plan> {
  const full = `${owner}/${name}`;
  const steps: Step[] = [];
  const notes: string[] = [];
  const again = `\`${commandName('git-flow-schematics')} github\``;

  /** A GET through `gh api`: the value, or `undefined` for a 404. Anything else is an error. */
  const get = async <T>(path: string): Promise<T | undefined> => {
    const result = await exec('gh', ['api', path]);
    if (result.ok) return JSON.parse(result.stdout) as T;
    if (/HTTP 404|Not Found/.test(result.stderr)) return undefined;
    throw new SchematicsException(`gh api ${path} failed: ${result.stderr.trim()}`);
  };
  /** A GET that may be refused (a plan or token without access): `undefined` then. */
  const tryGet = <T>(path: string): Promise<T | undefined> => get<T>(path).catch(() => undefined);

  const repo = await get<RepoInfo>(`repos/${full}`);
  if (!repo) {
    steps.push({
      description: `Create ${full} (${visibility})`,
      command: 'gh',
      args: ['repo', 'create', full, `--${visibility}`],
    });
  }

  // The local clone: origin and main.
  const inGit = (await exec('git', ['rev-parse', '--is-inside-work-tree'])).ok;
  let canPush = false;
  if (!inGit) {
    notes.push(
      `This folder is not a git repo, so main is not pushed: \`git init -b main\`, commit, then run ${again} again.`,
    );
  } else {
    const origin = await exec('git', ['remote', 'get-url', 'origin']);
    if (!origin.ok) {
      steps.push({
        description: `Add origin: https://github.com/${full}.git`,
        command: 'git',
        args: ['remote', 'add', 'origin', `https://github.com/${full}.git`],
      });
      canPush = true;
    } else {
      const points = parseRepository(origin.stdout.trim());
      canPush =
        points?.owner.toLowerCase() === owner.toLowerCase() &&
        points.name.toLowerCase() === name.toLowerCase();
      if (!canPush) {
        notes.push(`origin is ${origin.stdout.trim()}, not ${full}: main is not pushed.`);
      }
    }
  }

  const localMain =
    inGit && (await exec('git', ['rev-parse', '--verify', '--quiet', 'refs/heads/main'])).ok;
  let mainOnGitHub = repo !== undefined && (await get(`repos/${full}/branches/main`)) !== undefined;
  if (!mainOnGitHub && canPush && localMain) {
    steps.push({
      description: 'Push main',
      command: 'git',
      args: ['push', '--set-upstream', 'origin', 'main'],
    });
    mainOnGitHub = true;
  } else if (!mainOnGitHub && inGit && !localMain) {
    notes.push(
      `There is no main branch with a commit yet: commit on main, then run ${again} again.`,
    );
  }

  // The first push makes main the default; an existing repo may have another.
  if (repo?.default_branch && repo.default_branch !== 'main' && mainOnGitHub) {
    steps.push({
      description: `Make main the default branch (was ${repo.default_branch})`,
      command: 'gh',
      args: ['api', '--method', 'PATCH', `repos/${full}`, '-f', 'default_branch=main'],
    });
  }

  const permissions = repo
    ? await tryGet<WorkflowPermissions>(`repos/${full}/actions/permissions/workflow`)
    : undefined;
  if (
    permissions?.default_workflow_permissions !== 'write' ||
    permissions.can_approve_pull_request_reviews !== true
  ) {
    steps.push({
      description: 'Actions: write permissions, allowed to create pull requests',
      command: 'gh',
      args: [
        'api',
        '--method',
        'PUT',
        `repos/${full}/actions/permissions/workflow`,
        '-f',
        'default_workflow_permissions=write',
        '-F',
        'can_approve_pull_request_reviews=true',
      ],
      optional: true,
    });
  }

  const rulesets = repo ? await tryGet<{ name?: string }[]>(`repos/${full}/rulesets`) : undefined;
  if (!rulesets?.some((r) => r.name === RULESET_NAME)) {
    steps.push({
      description: `Ruleset "${RULESET_NAME}": main, v*, and their release branches`,
      command: 'gh',
      args: ['api', '--method', 'POST', `repos/${full}/rulesets`, '--input', '-'],
      input: JSON.stringify(rulesetBody()),
      optional: true,
    });
  }

  return { steps, notes };
}
