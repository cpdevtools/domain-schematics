import { chain, type Rule, type SchematicContext, type Tree } from '@angular-devkit/schematics';
import { assertTypeName, names } from '../../kit';
import { format, layerTarget, templates, writeToLayer } from '../common';

export interface EndpointOptions {
  domain: string;
  name: string;
  project?: string;
  route?: string;
  request?: boolean;
}

/**
 * Endpoints in a domain's Api layer: `<Domain>/Api/<Name>Endpoints.cs` with
 * `Map<Name>Endpoints()` and its route group; with `--request`, `Api/Requests/<Name>Request.cs`.
 */
export function endpoint(options: EndpointOptions): Rule {
  return chain([
    async (tree: Tree, context: SchematicContext) => {
      const name = options.name.replace(/Endpoints$/, '');
      assertTypeName(name);
      const target = await layerTarget(tree, options, 'Api');
      const route = options.route ?? `/${names(name).fileName}`;
      const vars = {
        name,
        route: route.startsWith('/') ? route : `/${route}`,
        tag: name.replace(/([a-z0-9])([A-Z])/g, '$1 $2'),
      };
      writeToLayer(tree, templates(__dirname), target, vars);
      if (options.request) writeToLayer(tree, templates(__dirname, 'files-request'), target, vars);
      context.logger.info(
        `${target.namespace}.${name}Endpoints: map it with endpoints.Map${name}Endpoints().`,
      );
    },
    format(),
  ]);
}

export default endpoint;
