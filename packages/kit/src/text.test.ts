import { HostTree } from '@angular-devkit/schematics';
import { ensureLines } from './text';

describe('ensureLines', () => {
  it('EnsureLines_NoFile_CreatesItWithTheLines', () => {
    const tree = new HostTree();

    expect(ensureLines(tree, '.gitignore', ['bin/', 'obj/'])).toEqual(['bin/', 'obj/']);
    expect(tree.readText('.gitignore')).toBe('bin/\nobj/\n');
  });

  it('EnsureLines_LastLineWithoutNewline_AddsOnlyTheMissingLines', () => {
    const tree = new HostTree();
    tree.create('.gitignore', 'node_modules/\nbin/');

    expect(ensureLines(tree, '.gitignore', ['bin/', 'obj/'])).toEqual(['obj/']);
    expect(tree.readText('.gitignore')).toBe('node_modules/\nbin/\nobj/\n');
  });

  it('EnsureLines_EveryLinePresent_ChangesNothing', () => {
    const tree = new HostTree();
    tree.create('.gitignore', 'bin/\nobj/\n');

    expect(ensureLines(tree, '.gitignore', ['obj/'])).toEqual([]);
    expect(tree.readText('.gitignore')).toBe('bin/\nobj/\n');
  });
});
