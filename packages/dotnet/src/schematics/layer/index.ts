import { chain, SchematicsException, type Rule, type Tree } from '@angular-devkit/schematics';
import {
  assertDomainName,
  cliName,
  createLayer,
  domainDir,
  hasContent,
  layersOf,
  parseLayer,
  projectContext,
} from '../../kit';
import { format } from '../common';

export interface LayerOptions {
  domain: string;
  name: string;
  project?: string;
}

/** A layer in an existing domain: `src/<Domain>/<Layer>/`. */
export function layer(options: LayerOptions): Rule {
  return chain([
    (tree: Tree) => {
      assertDomainName(options.domain);
      const layerName = parseLayer(options.name);
      const ctx = projectContext(tree, options.project);
      const dir = domainDir(ctx, options.domain);
      if (layersOf(tree, dir).length === 0) {
        throw new SchematicsException(
          `No domain ${options.domain} in ${ctx.project}. Create it with \`${cliName()} domain ${options.domain} --layers ${layerName}\`.`,
        );
      }
      if (hasContent(tree, `${dir}/${layerName}`)) {
        throw new SchematicsException(`${options.domain} already has a ${layerName} layer.`);
      }
      createLayer(tree, dir, layerName);
    },
    format(),
  ]);
}

export default layer;
