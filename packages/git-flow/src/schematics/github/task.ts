import type {
  SchematicContext,
  TaskConfiguration,
  TaskConfigurationGenerator,
  TaskExecutor,
  TaskExecutorFactory,
} from '@angular-devkit/schematics';
import { exec } from './exec';
import type { Step } from './plan';

/** The task's name: what a command line registers {@link githubTaskExecutor} under. */
export const GITHUB_TASK = 'cpdevtools-git-flow-github';

export interface GitHubTaskOptions {
  readonly repo: string;
  readonly steps: readonly Step[];
}

/** The GitHub changes `github` planned, run after the files are written (never on a dry run). */
export class GitHubTask implements TaskConfigurationGenerator<GitHubTaskOptions> {
  constructor(private readonly options: GitHubTaskOptions) {}

  toConfiguration(): TaskConfiguration<GitHubTaskOptions> {
    return { name: GITHUB_TASK, options: this.options };
  }
}

/** Runs the steps in order. A failed step stops the rest, unless it is optional. */
async function runSteps(
  options: GitHubTaskOptions | undefined,
  context: SchematicContext,
): Promise<void> {
  for (const step of options?.steps ?? []) {
    const result = await exec(step.command, step.args, step.input);
    const detail = result.stderr.trim();
    if (result.ok) {
      context.logger.info(`${options?.repo}: ${step.description}`);
    } else if (step.optional) {
      context.logger.warn(`${options?.repo}: could not ${lowerFirst(step.description)}: ${detail}`);
    } else {
      throw new Error(`${options?.repo}: ${step.description} failed: ${detail}`);
    }
  }
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * The executor of {@link GitHubTask}. A command line running `github`, or a collection that
 * extends this one, registers it: `runCli({ ..., taskExecutors: [githubTaskExecutor] })`.
 */
export const githubTaskExecutor = {
  name: GITHUB_TASK,
  create: () => Promise.resolve(runSteps as TaskExecutor),
} satisfies TaskExecutorFactory<void>;
