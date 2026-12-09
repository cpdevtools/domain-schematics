import type { Rule, SchematicContext, Tree } from '@angular-devkit/schematics';
import { repoTarget } from '../../repo';
import { exec } from './exec';
import { planGitHub, type Visibility } from './plan';
import { GitHubTask } from './task';

export interface GitHubOptions {
  /** The GitHub repo's name. Default: the root package.json's repository, its name, the folder. */
  repo?: string;
  /** The GitHub user or organization. Default: the root package.json's repository. */
  owner?: string;
  /** The visibility of a repo it creates; an existing repo keeps its own. */
  visibility?: Visibility;
}

/**
 * Puts the repo on GitHub as git-flow needs it, through the gh CLI and its login: creates the repo
 * when it doesn't exist, adds origin and pushes main, makes main the default branch, lets Actions
 * write and create pull requests, and adds the ruleset that protects the release lines from
 * deletion. Reads first and lists what it will change; the changes run after the files are
 * written, and not at all on a dry run. What is already in place is left as it is.
 */
export function github(options: GitHubOptions): Rule {
  return async (tree: Tree, context: SchematicContext) => {
    const target = repoTarget(tree, options, 'github');
    const full = `${target.owner}/${target.name}`;
    const plan = await planGitHub(target, options.visibility ?? 'private', exec);
    for (const note of plan.notes) context.logger.warn(note);
    if (plan.steps.length === 0) {
      context.logger.info(`${full}: nothing to change on GitHub.`);
      return;
    }
    context.logger.info(`${full} on GitHub:`);
    for (const step of plan.steps) context.logger.info(`  ${step.description}`);
    context.addTask(new GitHubTask({ repo: full, steps: plan.steps }));
  };
}

export default github;
