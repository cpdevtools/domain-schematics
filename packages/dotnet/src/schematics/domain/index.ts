import { chain, SchematicsException, type Rule, type SchematicContext, type Tree } from '@angular-devkit/schematics';
import {
  LAYERS,
  assertDomainName,
  cliName,
  createLayer,
  domainDir,
  layersOf,
  parseLayer,
  projectContext,
} from '../../kit';
import { format } from '../common';
import { list } from '../list';

export interface DomainOptions {
  name: string;
  layers?: string | string[];
  project?: string;
}

/**
 * A domain in a library: `src/<Domain>/<Layer>/` for each layer it starts with. The layers are
 * named, never assumed; the layer rules and the registrations cover the domain without changes.
 */
export function domain(options: DomainOptions): Rule {
  return chain([
    (tree: Tree, context: SchematicContext) => {
      assertDomainName(options.name);
      const layers = [...new Set(list(options.layers).map(parseLayer))];
      if (layers.length === 0) {
        throw new SchematicsException(
          `Name the layers the domain starts with: --layers ${LAYERS.join(',')} (any of them).`,
        );
      }
      const ctx = projectContext(tree, options.project);
      const dir = domainDir(ctx, options.name);
      // A folder holding only nested domains (ProductTypes with Standard/ and Wire/) is not one yet.
      if (layersOf(tree, dir).length > 0) {
        throw new SchematicsException(
          `${options.name} already exists in ${ctx.project}. Add a layer with \`${cliName()} layer ${options.name} <Layer>\`.`,
        );
      }
      const ordered = LAYERS.filter((l) => layers.includes(l));
      for (const layer of ordered) createLayer(tree, dir, layer);
      context.logger.info(`${ctx.project}.${options.name}: ${ordered.join(', ')}.`);
    },
    format(),
  ]);
}

export default domain;
