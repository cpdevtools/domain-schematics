import type { Rule, SchematicContext, Tree } from '@angular-devkit/schematics';
import { join } from 'node:path';
import { formatFiles } from '../kit';

/** The template folder of a schematic, beside its compiled `index.js`. */
export function templates(schematicDir: string, name = 'files'): string {
  return join(schematicDir, name);
}

/** A rule that formats what the run changed (JSON, Markdown, YAML). The last rule of every schematic. */
export function format(): Rule {
  return async (tree: Tree, context: SchematicContext) => {
    await formatFiles(tree, context);
  };
}
