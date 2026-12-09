import type { ExecResult } from './exec';
import { planGitHub, RULESET_NAME, rulesetBody } from './plan';
import { stubExec } from '../../testing/workspace';

const target = { owner: 'acme', name: 'orders' };
const ok = (stdout = ''): ExecResult => ({ ok: true, stdout, stderr: '' });
const fail = (stderr = ''): ExecResult => ({ ok: false, stdout: '', stderr });

/** A local clone on main with origin at acme/orders. */
const CLONE = {
  'git rev-parse --is-inside-work-tree': ok('true\n'),
  'git remote get-url origin': ok('git@github.com:acme/orders.git\n'),
  'git rev-parse --verify --quiet refs/heads/main': ok('abc\n'),
};

/** acme/orders on GitHub, set up as git-flow needs it. */
const DONE = {
  'gh api repos/acme/orders': JSON.stringify({ default_branch: 'main' }),
  'gh api repos/acme/orders/branches/main': JSON.stringify({ name: 'main' }),
  'gh api repos/acme/orders/actions/permissions/workflow': JSON.stringify({
    default_workflow_permissions: 'write',
    can_approve_pull_request_reviews: true,
  }),
  'gh api repos/acme/orders/rulesets': JSON.stringify([{ name: RULESET_NAME }]),
};

describe('planGitHub', () => {
  it('creates a missing repo, adds origin, pushes main, then the settings', async () => {
    const { exec } = stubExec({
      ...CLONE,
      'git remote get-url origin': fail('error: No such remote'),
    });
    const plan = await planGitHub(target, 'internal', exec);
    expect(plan.steps.map((s) => [s.command, ...s.args].join(' '))).toEqual([
      'gh repo create acme/orders --internal',
      'git remote add origin https://github.com/acme/orders.git',
      'git push --set-upstream origin main',
      'gh api --method PUT repos/acme/orders/actions/permissions/workflow -f default_workflow_permissions=write -F can_approve_pull_request_reviews=true',
      'gh api --method POST repos/acme/orders/rulesets --input -',
    ]);
    expect(JSON.parse(plan.steps[4].input ?? '')).toEqual(rulesetBody());
    expect(plan.steps.filter((s) => s.optional)).toHaveLength(2);
    expect(plan.notes).toEqual([]);
  });

  it('changes nothing on a repo that is set up', async () => {
    const { exec, calls } = stubExec({ ...CLONE, ...DONE });
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps).toEqual([]);
    expect(calls.every((c) => !/--method|repo create|push|remote add/.test(c.line))).toBe(true);
  });

  it('protects main, the maintenance lines and their release branches from deletion, with no bypass', () => {
    expect(rulesetBody()).toMatchObject({
      target: 'branch',
      enforcement: 'active',
      conditions: {
        ref_name: {
          include: [
            'refs/heads/main',
            'refs/heads/v*',
            'refs/heads/release/main',
            'refs/heads/release/v*',
          ],
        },
      },
      rules: [{ type: 'deletion' }],
      bypass_actors: [],
    });
  });

  it('makes main the default when the repo has another', async () => {
    const { exec } = stubExec({
      ...CLONE,
      ...DONE,
      'gh api repos/acme/orders': JSON.stringify({ default_branch: 'master' }),
    });
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps.map((s) => s.args.join(' '))).toEqual([
      'api --method PATCH repos/acme/orders -f default_branch=main',
    ]);
  });

  it('pushes main to an existing repo that has no main yet', async () => {
    const { exec } = stubExec({
      ...CLONE,
      ...DONE,
      'gh api repos/acme/orders/branches/main': fail('gh: Not Found (HTTP 404)'),
    });
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps.map((s) => s.description)).toEqual(['Push main']);
  });

  it('only fixes the Actions settings that are off', async () => {
    const { exec } = stubExec({
      ...CLONE,
      ...DONE,
      'gh api repos/acme/orders/actions/permissions/workflow': JSON.stringify({
        default_workflow_permissions: 'read',
        can_approve_pull_request_reviews: false,
      }),
    });
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps.map((s) => s.description)).toEqual([
      'Actions: write permissions, allowed to create pull requests',
    ]);
  });

  it('adds the ruleset when it cannot read the rulesets', async () => {
    const { exec } = stubExec({
      ...CLONE,
      ...DONE,
      'gh api repos/acme/orders/rulesets': fail('gh: Upgrade to GitHub Pro (HTTP 403)'),
    });
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps.map((s) => s.description)).toEqual([
      `Ruleset "${RULESET_NAME}": main, v*, and their release branches`,
    ]);
  });

  it('pushes nothing outside a git repo, and says what to do', async () => {
    const { exec } = stubExec({});
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps.map((s) => s.command)).toEqual(['gh', 'gh', 'gh']);
    expect(plan.notes).toEqual([expect.stringMatching(/not a git repo.*git init -b main/)]);
  });

  it('pushes nothing before the first commit on main', async () => {
    const { exec } = stubExec({
      ...CLONE,
      'git rev-parse --verify --quiet refs/heads/main': fail(),
    });
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps.some((s) => s.description === 'Push main')).toBe(false);
    expect(plan.notes).toEqual([expect.stringMatching(/no main branch with a commit/)]);
  });

  it('pushes nothing when origin is another repo', async () => {
    const { exec } = stubExec({
      ...CLONE,
      'git remote get-url origin': ok('https://github.com/acme/billing.git\n'),
    });
    const plan = await planGitHub(target, 'private', exec);
    expect(plan.steps.some((s) => s.command === 'git')).toBe(false);
    expect(plan.notes).toEqual([
      expect.stringMatching(/origin is .*billing.git, not acme\/orders/),
    ]);
  });

  it('stops on a GitHub error other than a missing repo', async () => {
    const { exec } = stubExec({
      'gh api repos/acme/orders': fail('gh auth login: not logged in'),
    });
    await expect(planGitHub(target, 'private', exec)).rejects.toThrow(
      /gh api repos\/acme\/orders failed: gh auth login/,
    );
  });
});
