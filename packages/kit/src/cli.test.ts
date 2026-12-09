import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLI_NAME_ENV, commandName, runCli } from './cli';

/** A collection with one schematic that fails with the command name it sees. */
function collection(): string {
  const dir = mkdtempSync(join(tmpdir(), 'kit-cli-'));
  writeFileSync(
    join(dir, 'collection.json'),
    JSON.stringify({
      schematics: { name: { description: 'Names the command.', factory: './name#name' } },
    }),
  );
  writeFileSync(
    join(dir, 'name.js'),
    `exports.name = () => () => { throw new Error('Run by ' + process.env.${CLI_NAME_ENV}); };`,
  );
  return join(dir, 'collection.json');
}

describe('commandName', () => {
  it('is the fallback outside runCli', () => {
    expect(commandName('dotnet-schematics')).toBe('dotnet-schematics');
  });

  it('is the name runCli runs under, and the fallback again after it', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const code = await runCli({
        name: 'acme-schematics',
        collection: collection(),
        argv: ['name', '--dry-run'],
      });

      expect(code).toBe(1);
      expect(errors).toHaveBeenCalledWith('Run by acme-schematics');
      expect(commandName('dotnet-schematics')).toBe('dotnet-schematics');
    } finally {
      errors.mockRestore();
    }
  });
});
