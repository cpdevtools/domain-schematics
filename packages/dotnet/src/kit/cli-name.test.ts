import { HostTree } from '@angular-devkit/schematics';
import { CLI_NAME_ENV } from '@cpdevtools/schematics-kit';
import { cliName } from './cli-name';
import { workspace } from './workspace';

describe('cliName', () => {
  afterEach(() => {
    delete process.env[CLI_NAME_ENV];
  });

  it('is dotnet-schematics outside a command', () => {
    expect(cliName()).toBe('dotnet-schematics');
  });

  it('names the command running the schematics in messages', () => {
    process.env[CLI_NAME_ENV] = 'acme-schematics';
    const tree = new HostTree();
    tree.create('package.json', JSON.stringify({ name: 'acme-orders' }));

    expect(() => workspace(tree)).toThrow('Run `acme-schematics init` first.');
  });
});
