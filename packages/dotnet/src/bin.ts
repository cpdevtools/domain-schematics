#!/usr/bin/env node
/**
 * `dotnet-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`
 *
 * Runs a schematic of the collection in the current folder, the workspace root. Positional
 * arguments fill the options the schematic's schema takes from argv (`init Acme.Orders`);
 * `--root-namespace Acme.Orders` and `--root-namespace=Acme.Orders` set an option by name.
 */
import { logging, schema } from '@angular-devkit/core';
import { NodeWorkflow } from '@angular-devkit/schematics/tools';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const COLLECTION = join(__dirname, 'collection.json');

interface CollectionJson {
  schematics: Record<string, { description: string; hidden?: boolean }>;
}

function usage(): string {
  const collection = JSON.parse(readFileSync(COLLECTION, 'utf-8')) as CollectionJson;
  const lines = Object.entries(collection.schematics)
    .filter(([, s]) => !s.hidden)
    .map(([name, s]) => `  ${name.padEnd(14)} ${s.description}`);
  return [
    'Usage: dotnet-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]',
    '',
    'Schematics:',
    ...lines,
  ].join('\n');
}

/** `true`, `false` and numbers as their types; everything else as given. */
function coerce(value: string): string | boolean | number {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

const [command, ...rest] = process.argv.slice(2);
if (command === undefined || command === '--help' || command === '-h') {
  console.log(usage());
  process.exit(0);
}

const positional: string[] = [];
const options: Record<string, string | boolean | number> = {};
for (let i = 0; i < rest.length; i++) {
  const arg = rest[i];
  if (!arg.startsWith('--')) {
    positional.push(arg);
    continue;
  }
  const [key, inline] = arg.slice(2).split(/=(.*)/s, 2);
  const camel = key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  if (inline !== undefined) options[camel] = coerce(inline);
  else if (rest[i + 1] !== undefined && !rest[i + 1].startsWith('--')) options[camel] = coerce(rest[++i]);
  else options[camel] = true;
}

const logger = new logging.Logger('dotnet-schematics');
logger.subscribe((entry) => {
  if (entry.level === 'warn' || entry.level === 'error' || entry.level === 'fatal') {
    console.error(entry.message);
  } else if (entry.level !== 'debug') {
    console.log(entry.message);
  }
});

const dryRun = options.dryRun === true;
delete options.dryRun;
const root = process.cwd();
const workflow = new NodeWorkflow(root, {
  dryRun,
  packageManager: 'pnpm',
  resolvePaths: [root, __dirname],
  schemaValidation: true,
});
workflow.registry.addPostTransform(schema.transforms.addUndefinedDefaults);
workflow.registry.addSmartDefaultProvider('argv', (s: { index?: number }) =>
  s.index !== undefined ? positional[s.index] : undefined,
);
workflow.reporter.subscribe((event) => {
  const path = event.path.replace(/^\//, '');
  switch (event.kind) {
    case 'create':
      console.log(`CREATE ${path}`);
      break;
    case 'update':
      console.log(`UPDATE ${path}`);
      break;
    case 'delete':
      console.log(`DELETE ${path}`);
      break;
    case 'rename':
      console.log(`RENAME ${path} => ${event.to.replace(/^\//, '')}`);
      break;
    case 'error':
      console.error(`ERROR ${path}: ${event.description}`);
      break;
  }
});
workflow.lifeCycle.subscribe((event) => {
  if (event.kind === 'end' && dryRun) console.log('Dry run: nothing was written.');
});

workflow
  .execute({ collection: COLLECTION, schematic: command, options, logger })
  .toPromise()
  .then(
    () => undefined,
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    },
  );
