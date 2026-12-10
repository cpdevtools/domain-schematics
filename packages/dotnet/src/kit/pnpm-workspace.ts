import type { Tree } from '@angular-devkit/schematics';
import { isMap, isSeq, parseDocument } from 'yaml';

/**
 * Makes sure `pnpm-workspace.yaml` lists `pattern` under `packages`, keeping its comments; creates
 * the file when there is none. Returns whether it changed anything.
 */
export function ensureWorkspacePackages(tree: Tree, pattern: string): boolean {
  const path = 'pnpm-workspace.yaml';
  if (!tree.exists(path)) {
    tree.create(path, `packages:\n  - '${pattern}'\n`);
    return true;
  }
  const doc = parseDocument(tree.readText(path));
  const packages = doc.get('packages');
  if (isSeq(packages)) {
    if (
      packages.items.some((item) => String((item as { value?: unknown }).value ?? item) === pattern)
    ) {
      return false;
    }
    packages.add(doc.createNode(pattern));
  } else {
    doc.set('packages', doc.createNode([pattern]));
    // First, as in pnpm's own examples: the keys after it are settings.
    if (isMap(doc.contents)) doc.contents.items.unshift(doc.contents.items.pop()!);
  }
  tree.overwrite(path, doc.toString());
  return true;
}
