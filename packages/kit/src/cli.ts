import { logging, schema } from '@angular-devkit/core';
import { NodeWorkflow } from '@angular-devkit/schematics/tools';
import { dirname } from 'node:path';

/** The usage text: the collection's schematics, with those of the collections it extends. */
function usage(name: string, collectionPath: string): string {
  const workflow = new NodeWorkflow(process.cwd(), {
    resolvePaths: [process.cwd(), dirname(collectionPath)],
  });
  const collection = workflow.engine.createCollection(collectionPath);
  const lines = collection
    .listSchematicNames()
    .map((schematic) => {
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

export interface CliOptions {
  /** The command name, for the usage text and the logger: `dotnet-schematics`. */
  readonly name: string;
  /** The path of the collection's built `collection.json`. */
  readonly collection: string;
  /** The arguments after the command name; `process.argv.slice(2)` by default. */
  readonly argv?: readonly string[];
}

/**
 * Runs a schematic of a collection in the current folder, the workspace root:
 * `<name> <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`. Positional arguments fill
 * the options the schematic's schema takes from argv (`$default: { $source: 'argv', index: 0 }`);
 * `--root-namespace Acme.Orders` and `--root-namespace=Acme.Orders` set an option by name. No
 * schematic, `--help` or `-h` prints the collection's schematics. Resolves to the exit code.
 */
export function runCli({ name, collection, argv = process.argv.slice(2) }: CliOptions): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === '--help' || command === '-h') {
    console.log(usage(name, collection));
    return Promise.resolve(0);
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
