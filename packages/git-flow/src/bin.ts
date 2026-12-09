#!/usr/bin/env node
/**
 * `git-flow-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`
 *
 * Runs a schematic of the collection in the current folder, the workspace root: `init` puts it on
 * git-flow, `github` puts it on GitHub.
 */
import { runCli } from '@cpdevtools/schematics-kit';
import { join } from 'node:path';
import { githubTaskExecutor } from './schematics/github/task';

void runCli({
  name: 'git-flow-schematics',
  collection: join(__dirname, 'collection.json'),
  taskExecutors: [githubTaskExecutor],
}).then((code) => (process.exitCode = code));
