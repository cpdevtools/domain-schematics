import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCli } from './cli';

/**
 * A collection with one schematic, `probe`, that writes its options to `<name>.json`: a name from
 * argv, a boolean that defaults to true and a string. `extended/` extends it with no schematics of
 * its own.
 */
function probeCollection(): string {
  const dir = mkdtempSync(join(tmpdir(), 'kit-cli-collection-'));
  writeFileSync(
    join(dir, 'collection.json'),
    JSON.stringify({
      schematics: {
        probe: {
          description: 'Writes its options.',
          factory: './index#probe',
          schema: './schema.json',
        },
      },
    }),
  );
  writeFileSync(
    join(dir, 'schema.json'),
    JSON.stringify({
      type: 'object',
      properties: {
        name: { type: 'string', $default: { $source: 'argv', index: 0 } },
        packable: { type: 'boolean', default: true },
        label: { type: 'string' },
      },
      required: ['name'],
    }),
  );
  writeFileSync(
    join(dir, 'index.js'),
    'exports.probe = (options) => (tree) => tree.create(`${options.name}.json`, JSON.stringify(options));\n',
  );
  mkdirSync(join(dir, 'extended'));
  writeFileSync(
    join(dir, 'extended/collection.json'),
    JSON.stringify({ extends: ['../collection.json'], schematics: {} }),
  );
  return dir;
}

const collection = probeCollection();
let workspace: string;
let logged: string[];

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), 'kit-cli-'));
  vi.spyOn(process, 'cwd').mockReturnValue(workspace);
  logged = [];
  vi.spyOn(console, 'log').mockImplementation((message: string) => void logged.push(message));
  vi.spyOn(console, 'error').mockImplementation((message: string) => void logged.push(message));
});

afterEach(() => {
  vi.restoreAllMocks();
});

function run(...argv: string[]): Promise<number> {
  return runCli({
    name: 'probe-schematics',
    collection: join(collection, 'collection.json'),
    argv,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function written(name: string): any {
  return JSON.parse(readFileSync(join(workspace, `${name}.json`), 'utf8'));
}

describe('runCli flags', () => {
  it('takes the word after --dry-run as a positional and writes nothing', async () => {
    expect(await run('probe', '--dry-run', 'Integrations')).toBe(0);

    expect(logged).toContain('CREATE Integrations.json');
    expect(logged).toContain('Dry run: nothing was written.');
    expect(readdirSync(workspace)).toEqual([]);
  });

  it("takes the word after a schema's boolean option as a positional", async () => {
    expect(await run('probe', '--packable', 'Integrations')).toBe(0);

    expect(written('Integrations')).toMatchObject({ name: 'Integrations', packable: true });
  });

  it.each([['--packable=false'], ['--packable', 'false'], ['--no-packable']])(
    'turns a boolean option off with %s',
    async (...flag) => {
      expect(await run('probe', ...flag, 'Integrations')).toBe(0);

      expect(written('Integrations')).toMatchObject({ name: 'Integrations', packable: false });
    },
  );

  it('still takes the word after a string option as its value', async () => {
    expect(await run('probe', '--label', 'Orders', 'Integrations')).toBe(0);

    expect(written('Integrations')).toMatchObject({ name: 'Integrations', label: 'Orders' });
  });

  it('reads the boolean options of a schematic from a collection it extends', async () => {
    const extended = join(collection, 'extended/collection.json');
    const argv = ['probe', '--packable', 'Integrations'];

    expect(await runCli({ name: 'probe-schematics', collection: extended, argv })).toBe(0);

    expect(written('Integrations')).toMatchObject({ name: 'Integrations', packable: true });
  });
});
