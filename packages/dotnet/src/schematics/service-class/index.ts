import { chain, type Rule, type SchematicContext, type Tree } from '@angular-devkit/schematics';
import { assertTypeName } from '../../kit';
import { format, layerTarget, templates, writeToLayer } from '../common';

export type Lifetime = 'scoped' | 'transient' | 'singleton';

export interface ServiceClassOptions {
  domain: string;
  name: string;
  project?: string;
  lifetime?: Lifetime;
}

const ATTRIBUTES: Record<Lifetime, string> = {
  scoped: 'RegisterScoped',
  transient: 'RegisterTransient',
  singleton: 'RegisterSingleton',
};

/**
 * A service in a domain's Feature layer: `<Domain>/Feature/<Name>.cs`, registered by its Injectio
 * attribute in the project's `Add<Project>()`.
 */
export function serviceClass(options: ServiceClassOptions): Rule {
  return chain([
    async (tree: Tree, context: SchematicContext) => {
      assertTypeName(options.name);
      const target = await layerTarget(tree, options, 'Feature');
      writeToLayer(tree, templates(__dirname), target, {
        name: options.name,
        attribute: ATTRIBUTES[options.lifetime ?? 'scoped'],
      });
      context.logger.info(`${target.namespace}.${options.name}`);
    },
    format(),
  ]);
}

export default serviceClass;
