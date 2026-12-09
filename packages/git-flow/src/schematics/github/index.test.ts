import { runner, runSchematic, stubExec, workspace } from '../../testing/workspace';
import { useExec } from './exec';
import { GITHUB_TASK, githubTaskExecutor } from './task';
import type { Step } from './plan';

afterEach(() => useExec(undefined));

describe('github', () => {
  it('plans the changes as a task and changes nothing itself', async () => {
    const { exec, calls } = stubExec({});
    useExec(exec);
    const tree = workspace({ repository: 'https://github.com/acme/orders' });
    await runSchematic('github', { visibility: 'public' }, tree);

    expect(calls.some((c) => /repo create|--method|push|remote add/.test(c.line))).toBe(false);
    expect(runner.tasks).toHaveLength(1);
    const [task] = runner.tasks;
    expect(task.name).toBe(GITHUB_TASK);
    const options = task.options as { repo: string; steps: Step[] };
    expect(options.repo).toBe('acme/orders');
    expect(options.steps[0].args).toEqual(['repo', 'create', 'acme/orders', '--public']);
  });
});

describe('githubTaskExecutor', () => {
  const step = (description: string, optional = false): Step => ({
    description,
    command: 'gh',
    args: ['api', description],
    optional,
  });
  const context = () => {
    const logs: string[] = [];
    const log = (level: string) => (message: string) => logs.push(`${level} ${message}`);
    return {
      logs,
      context: { logger: { info: log('info'), warn: log('warn') } } as never,
    };
  };

  it('runs the steps in order and reports an optional one that fails', async () => {
    const { exec, calls } = stubExec({ 'gh api one': '', 'gh api three': '' });
    useExec(exec);
    const run = await githubTaskExecutor.create();
    const { logs, context: ctx } = context();
    await run({ repo: 'acme/orders', steps: [step('one'), step('Two', true), step('three')] }, ctx);
    expect(calls.map((c) => c.line)).toEqual(['gh api one', 'gh api Two', 'gh api three']);
    expect(logs).toEqual([
      'info acme/orders: one',
      'warn acme/orders: could not two: gh: Not Found (HTTP 404)',
      'info acme/orders: three',
    ]);
  });

  it('stops at a required step that fails', async () => {
    const { exec, calls } = stubExec({});
    useExec(exec);
    const run = await githubTaskExecutor.create();
    await expect(
      run({ repo: 'acme/orders', steps: [step('Create'), step('after')] }, context().context),
    ).rejects.toThrow(/acme\/orders: Create failed/);
    expect(calls).toHaveLength(1);
  });
});
