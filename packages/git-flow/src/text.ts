import type { Tree } from '@angular-devkit/schematics';

/**
 * Appends the lines a line-list file (`.gitignore`) is missing, creating it when it doesn't exist.
 * Returns the lines it added.
 */
export function ensureLines(tree: Tree, path: string, lines: readonly string[]): string[] {
  const text = tree.exists(path) ? tree.readText(path) : '';
  const present = new Set(text.split(/\r?\n/).map((l) => l.trim()));
  const missing = lines.filter((l) => !present.has(l));
  if (missing.length === 0) return [];
  const prefix = text === '' || text.endsWith('\n') ? text : text + '\n';
  const content = prefix + missing.join('\n') + '\n';
  if (tree.exists(path)) tree.overwrite(path, content);
  else tree.create(path, content);
  return missing;
}
