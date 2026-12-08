import { chain, type Rule, type SchematicContext, type Tree } from '@angular-devkit/schematics';
import { assertTypeName } from '../../kit';
import { format, layerTarget, templates, writeToLayer } from '../common';

export interface ModelOptions {
  domain: string;
  name: string;
  project?: string;
}

/** A record in a domain's Model layer: `<Domain>/Model/<Name>.cs`. */
export function model(options: ModelOptions): Rule {
  return chain([
    async (tree: Tree, context: SchematicContext) => {
      assertTypeName(options.name);
      const target = await layerTarget(tree, options, 'Model');
      writeToLayer(tree, templates(__dirname), target, { name: options.name });
      context.logger.info(`${target.namespace}.${options.name}`);
    },
    format(),
  ]);
}

export default model;
