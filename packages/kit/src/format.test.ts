import { HostTree } from '@angular-devkit/schematics';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatFiles } from './format';

describe('formatFiles', () => {
  it('uses a .prettierrc the run writes, before it is on disk', async () => {
    const tree = new HostTree();
    tree.create('.prettierrc', JSON.stringify({ singleQuote: true }));
    tree.create('config.yml', 'name: "x"\n');

    await formatFiles(tree, undefined, mkdtempSync(join(tmpdir(), 'kit-format-')));

    expect(tree.readText('config.yml')).toBe("name: 'x'\n");
  });

  it("uses prettier's defaults without one", async () => {
    const tree = new HostTree();
    tree.create('config.yml', "name: 'x'\n");

    await formatFiles(tree, undefined, mkdtempSync(join(tmpdir(), 'kit-format-')));

    expect(tree.readText('config.yml')).toBe('name: "x"\n');
  });
});
