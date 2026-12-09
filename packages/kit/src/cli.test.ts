import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MockInstance } from 'vitest';
import { runCli } from './cli';

// Extends ./base/collection.json, which has the one schematic, `make`: it writes made.txt.
const collection = join(__dirname, 'testing', 'collection', 'collection.json');

const collectionUsage = [
  'Usage: kit-test <schematic> [<arg>...] [--<option> <value>...] [--dry-run]',
  '',
  'Schematics:',
  '  make           Writes made.txt.',
].join('\n');

const makeUsage = [
  'Usage: kit-test make <name> [<folder>] [--<option> <value>...] [--dry-run]',
  '',
  'Writes made.txt.',
  '',
  'Arguments:',
  '  <name>    What made.txt says. (string, required; or --name)',
  '  <folder>  Where made.txt goes. (string; or --folder)',
  '',
  'Options:',
  '  --count <number>      How many lines. (default: 1)',
  '  --style <plain|loud>  How the lines look. (default: plain)',
  '  --force               Overwrite made.txt.',
  '  --dry-run             List the changes without writing them.',
].join('\n');

describe('runCli', () => {
  const cwd = process.cwd();
  let root: string;
  let log: MockInstance<typeof console.log>;
  let error: MockInstance<typeof console.error>;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'kit-cli-'));
    process.chdir(root);
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
  });

  const run = (...argv: string[]) => runCli({ name: 'kit-test', collection, argv });
  const printed = (spy: MockInstance) => spy.mock.calls.map((args) => args.join(' ')).join('\n');

  it('prints the schematics, with those of extended collections, for no schematic, --help or -h', async () => {
    for (const argv of [[], ['--help'], ['-h']]) {
      log.mockClear();
      expect(await run(...argv)).toBe(0);
      expect(printed(log)).toBe(collectionUsage);
    }
  });

  it("prints a schematic's arguments and options for --help after it, and writes nothing", async () => {
    expect(await run('make', 'thing', '--help')).toBe(0);

    expect(printed(log)).toBe(makeUsage);
    expect(readdirSync(root)).toEqual([]);
  });

  it('takes -h anywhere after the schematic, among other options', async () => {
    expect(await run('make', '--force', '-h', 'thing', '--count', '2')).toBe(0);

    expect(printed(log)).toBe(makeUsage);
    expect(readdirSync(root)).toEqual([]);
  });

  it('prints the schematics and an error for --help after an unknown schematic', async () => {
    expect(await run('nope', '--help')).toBe(1);

    expect(printed(log)).toBe('');
    expect(printed(error)).toContain(collectionUsage);
    expect(printed(error)).toContain('Schematic "nope" not found');
  });

  it('runs the schematic without --help', async () => {
    expect(await run('make', 'thing')).toBe(0);

    expect(readFileSync(join(root, 'made.txt'), 'utf8')).toBe('thing\n');
    expect(printed(log)).toBe('CREATE made.txt');
  });
});
