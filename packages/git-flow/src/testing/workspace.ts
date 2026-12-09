import { HostTree, type Tree } from '@angular-devkit/schematics';
import { SchematicTestRunner, type UnitTestTree } from '@angular-devkit/schematics/testing';
import { readJson } from '@cpdevtools/schematics-kit';
import { join } from 'node:path';
import type { Exec, ExecResult } from '../schematics/github/exec';
import { githubTaskExecutor } from '../schematics/github/task';

export const runner = new SchematicTestRunner(
  '@cpdevtools/git-flow-schematics',
  // The built collection: the schematics run as published (the test script builds first).
  join(__dirname, '../../dist/collection.json'),
);
// As the command line does (`addTask` refuses a task nothing executes); the test runner records
// tasks and never runs them. It registers only the devkit's own, on a private engine host.
(
  runner as unknown as {
    _engineHost: { registerTaskExecutor(factory: typeof githubTaskExecutor): void };
  }
)._engineHost.registerTaskExecutor(githubTaskExecutor);

/** Runs a schematic of the collection by name, with its schema's defaults, as the CLI would. */
export function runSchematic(name: string, options: object, tree: Tree): Promise<UnitTestTree> {
  return runner.runSchematic(name, options, tree);
}

/** An empty folder. */
export function emptyTree(): Tree {
  return new HostTree();
}

/** A root package.json and nothing else. */
export function workspace(pkg: Record<string, unknown> = {}): Tree {
  const tree = new HostTree();
  tree.create('package.json', JSON.stringify(pkg, null, 2) + '\n');
  return tree;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readJsonFile(tree: Tree, path: string): any {
  return readJson(tree, path);
}

/** A call the stub was given: `gh api repos/acme/orders`. */
export interface Call {
  readonly line: string;
  readonly input?: string;
}

/**
 * A stand-in for `gh` and `git`: answers by the command line (`gh api repos/acme/orders`), a
 * success with `stdout` for a string, the result as given for an object; anything else fails like
 * a 404. Records every call.
 */
export function stubExec(answers: Record<string, string | ExecResult>): {
  exec: Exec;
  calls: Call[];
} {
  const calls: Call[] = [];
  const exec: Exec = (command, args, input) => {
    const line = [command, ...args].join(' ');
    calls.push({ line, input });
    const answer = answers[line];
    if (answer === undefined) {
      return Promise.resolve({ ok: false, stdout: '', stderr: 'gh: Not Found (HTTP 404)' });
    }
    return Promise.resolve(
      typeof answer === 'string' ? { ok: true, stdout: answer, stderr: '' } : answer,
    );
  };
  return { exec, calls };
}
