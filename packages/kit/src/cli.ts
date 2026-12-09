import { json, logging, schema } from '@angular-devkit/core';
import type { TaskExecutorFactory } from '@angular-devkit/schematics';
import type { FileSystemCollection } from '@angular-devkit/schematics/tools';
import { NodeWorkflow } from '@angular-devkit/schematics/tools';
import { dirname } from 'node:path';
import { names } from './names';

/** The collection at a `collection.json` path, with the collections it extends. */
function openCollection(collectionPath: string): FileSystemCollection {
  const workflow = new NodeWorkflow(process.cwd(), {
    resolvePaths: [process.cwd(), dirname(collectionPath)],
  });
  return workflow.engine.createCollection(collectionPath);
}

/** The usage text: the collection's schematics, with those of the collections it extends. */
function usage(name: string, collectionPath: string): string {
  const collection = openCollection(collectionPath);
  const lines = collection.listSchematicNames().map((schematic) => {
    const { description } = collection.createSchematic(schematic).description;
    return `  ${schematic.padEnd(14)} ${description}`;
  });
  return [
    `Usage: ${name} <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`,
    '',
    'Schematics:',
    ...lines,
  ].join('\n');
}

/** A schema property, as far as the help text reads it. */
interface OptionSchema {
  readonly type?: string | readonly string[];
  readonly description?: string;
  readonly default?: unknown;
  readonly enum?: readonly unknown[];
  readonly $default?: { readonly $source?: string; readonly index?: number };
}

/** Two-column lines: the labels padded to the longest. */
function columns(rows: readonly (readonly [string, string])[]): string[] {
  const width = Math.max(...rows.map(([label]) => label.length));
  return rows.map(([label, text]) => `  ${label.padEnd(width)}  ${text}`.trimEnd());
}

/**
 * The help text of one schematic, from its schema: its description, the positional arguments (the
 * options it takes from argv) and its other options, with their types and defaults.
 */
function schematicUsage(name: string, collectionPath: string, schematic: string): string {
  const { description, schemaJson } =
    openCollection(collectionPath).createSchematic(schematic).description;
  const properties = (schemaJson?.properties ?? {}) as Record<string, OptionSchema>;
  const required = new Set((schemaJson?.required ?? []) as string[]);
  const type = (option: OptionSchema): string =>
    option.enum?.join('|') ?? [option.type ?? 'value'].flat().join('|');
  /** The description, then `(<notes>; or <alias>)`: the type of an argument, required, the default. */
  const describe = (key: string, option: OptionSchema, notes: string[], alias?: string): string => {
    if (required.has(key)) notes.push('required');
    if (option.default !== undefined) {
      const value =
        typeof option.default === 'string' ? option.default : JSON.stringify(option.default);
      notes.push(`default: ${value}`);
    }
    const parts = [notes.join(', '), alias && `or ${alias}`].filter(Boolean).join('; ');
    return [option.description, parts && `(${parts})`].filter(Boolean).join(' ');
  };

  const entries = Object.entries(properties);
  const args = entries
    .filter(([, option]) => option.$default?.$source === 'argv')
    .sort(([, a], [, b]) => (a.$default?.index ?? 0) - (b.$default?.index ?? 0));
  const options = entries.filter(([, option]) => option.$default?.$source !== 'argv');
  const argLabel = (key: string): string => `<${names(key).fileName}>`;

  return [
    [
      `Usage: ${name} ${schematic}`,
      ...args.map(([key]) => (required.has(key) ? argLabel(key) : `[${argLabel(key)}]`)),
      '[--<option> <value>...] [--dry-run]',
    ].join(' '),
    '',
    description,
    ...(args.length > 0
      ? [
          '',
          'Arguments:',
          ...columns(
            args.map(([key, option]) => [
              argLabel(key),
              describe(key, option, [type(option)], `--${names(key).fileName}`),
            ]),
          ),
        ]
      : []),
    '',
    'Options:',
    ...columns([
      ...options.map(([key, option]): [string, string] => [
        option.type === 'boolean'
          ? `--${names(key).fileName}`
          : `--${names(key).fileName} <${type(option)}>`,
        describe(key, option, []),
      ]),
      ['--dry-run', 'List the changes without writing them.'],
    ]),
  ].join('\n');
}

/** `true`, `false` and numbers as their types; everything else as given. */
function coerce(value: string): string | boolean | number {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

/** The environment variable runCli puts the running command's name in. */
export const CLI_NAME_ENV = 'SCHEMATICS_CLI_NAME';

/**
 * The name of the command running the schematics, for messages that tell the user what to run
 * next: the `name` runCli was given, or `fallback` outside it (tests, `ng generate`). An
 * environment variable rather than module state, so a collection that extends another one and
 * loads its own copy of this package still sees it.
 */
export function commandName(fallback: string): string {
  return process.env[CLI_NAME_ENV] || fallback;
}

/** An option's name in camelCase, as the schema has it: `root-namespace` is `rootNamespace`. */
function camelCase(key: string): string {
  return key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

/**
 * The options that are flags: `dryRun` and the schematic's boolean options, read from its schema
 * (in the collection or one it extends). Only `dryRun` for a schematic that doesn't exist; running
 * it reports that.
 */
function booleanOptions(collectionPath: string, schematic: string): Set<string> {
  const booleans = new Set(['dryRun']);
  try {
    const { schemaJson } = openCollection(collectionPath).createSchematic(schematic).description;
    const properties = schemaJson?.properties;
    if (properties !== undefined && json.isJsonObject(properties)) {
      for (const [key, property] of Object.entries(properties)) {
        if (property !== undefined && json.isJsonObject(property) && property.type === 'boolean') {
          booleans.add(key);
        }
      }
    }
  } catch {
    // An unknown schematic: execute() reports it.
  }
  return booleans;
}

export interface CliOptions {
  /** The command name, for the usage text and the logger: `dotnet-schematics`. */
  readonly name: string;
  /** The path of the collection's built `collection.json`. */
  readonly collection: string;
  /** The arguments after the command name; `process.argv.slice(2)` by default. */
  readonly argv?: readonly string[];
  /**
   * Executors for the tasks the collection's schematics add (`context.addTask`), beyond the
   * devkit's own. Tasks run after the files are written, and not on a dry run.
   */
  readonly taskExecutors?: readonly TaskExecutorFactory<unknown>[];
}

/**
 * Runs a schematic of a collection in the current folder, the workspace root:
 * `<name> <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`. Positional arguments fill
 * the options the schematic's schema takes from argv (`$default: { $source: 'argv', index: 0 }`);
 * `--root-namespace Acme.Orders` and `--root-namespace=Acme.Orders` set an option by name. The
 * schema's boolean options and `--dry-run` are flags: `--request`, `--request=false`,
 * `--request false` or `--no-request`; any other word after a flag is a positional argument. No
 * schematic, `--help` or `-h` prints the collection's schematics; `--help` or `-h` after a
 * schematic prints its arguments and options and runs nothing. Resolves to the exit code.
 */
export function runCli({
  name,
  collection,
  argv = process.argv.slice(2),
  taskExecutors = [],
}: CliOptions): Promise<number> {
  const [command, ...rest] = argv;
  const help = argv.includes('--help') || argv.includes('-h');
  if (command === undefined || (help && command.startsWith('-'))) {
    console.log(usage(name, collection));
    return Promise.resolve(0);
  }
  if (help) {
    try {
      console.log(schematicUsage(name, collection, command));
      return Promise.resolve(0);
    } catch (error) {
      console.error(usage(name, collection));
      console.error('');
      console.error(error instanceof Error ? error.message : String(error));
      return Promise.resolve(1);
    }
  }

  const booleans = booleanOptions(collection, command);
  const positional: string[] = [];
  const options: Record<string, string | boolean | number> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const [key, inline] = arg.slice(2).split(/=(.*)/s, 2);
    const camel = camelCase(key);
    const negated = key.startsWith('no-') ? camelCase(key.slice(3)) : undefined;
    const next = rest[i + 1];
    if (inline !== undefined) options[camel] = coerce(inline);
    else if (negated !== undefined && !booleans.has(camel) && booleans.has(negated)) {
      options[negated] = false;
    } else if (booleans.has(camel)) {
      // A flag takes only `true` or `false` after it: `--dry-run Integrations` is a positional.
      options[camel] = next === 'true' || next === 'false' ? coerce(rest[++i]) : true;
    } else if (next !== undefined && !next.startsWith('--')) options[camel] = coerce(rest[++i]);
    else options[camel] = true;
  }

  const logger = new logging.Logger(name);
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
    resolvePaths: [root, dirname(collection)],
    schemaValidation: true,
  });
  for (const executor of taskExecutors) workflow.engineHost.registerTaskExecutor(executor);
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

  // In a then(): an unknown schematic throws before execute() returns.
  const previousName = process.env[CLI_NAME_ENV];
  process.env[CLI_NAME_ENV] = name;
  return Promise.resolve()
    .then(() => workflow.execute({ collection, schematic: command, options, logger }).toPromise())
    .then(
      () => 0,
      (error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
      },
    )
    .finally(() => {
      if (previousName === undefined) delete process.env[CLI_NAME_ENV];
      else process.env[CLI_NAME_ENV] = previousName;
    });
}
