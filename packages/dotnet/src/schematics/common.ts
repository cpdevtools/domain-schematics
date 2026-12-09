import {
  SchematicsException,
  type Rule,
  type SchematicContext,
  type Tree,
} from '@angular-devkit/schematics';
import { join } from 'node:path';
import {
  assertDomainName,
  canPrompt,
  cliName,
  confirm,
  createLayer,
  domainDir,
  dropGitkeep,
  formatFiles,
  generateFiles,
  layersOf,
  projectContext,
  type Layer,
  type ProjectContext,
} from '../kit';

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

/** Where a class goes: the project, the domain, the layer folder and its namespace. */
export interface LayerTarget {
  readonly ctx: ProjectContext;
  readonly domain: string;
  readonly layer: Layer;
  /** `projects/Acme.Orders/src/Catalog/Feature` */
  readonly dir: string;
  /** `Acme.Orders.Catalog.Feature` */
  readonly namespace: string;
}

/**
 * The layer folder of an existing domain. A missing layer is created only after asking; without a
 * terminal to ask on it refuses and names the command that adds it.
 */
export async function layerTarget(
  tree: Tree,
  options: { domain: string; project?: string },
  layer: Layer,
): Promise<LayerTarget> {
  assertDomainName(options.domain);
  const ctx = projectContext(tree, options.project);
  const dir = domainDir(ctx, options.domain);
  const project = options.project ? ` --project ${options.project}` : '';
  const layers = layersOf(tree, dir);
  if (layers.length === 0) {
    throw new SchematicsException(
      `No domain ${options.domain} in ${ctx.project}. Create it with \`${cliName()} domain ${options.domain} --layers ${layer}${project}\`.`,
    );
  }
  if (!layers.includes(layer)) {
    const add = `${cliName()} layer ${options.domain} ${layer}${project}`;
    if (!canPrompt()) {
      throw new SchematicsException(
        `${options.domain} has no ${layer} layer. Add it first: \`${add}\`.`,
      );
    }
    if (!(await confirm(`${options.domain} has no ${layer} layer. Create it?`))) {
      throw new SchematicsException(`Stopped: ${options.domain} has no ${layer} layer (\`${add}\` adds it).`);
    }
    createLayer(tree, dir, layer);
  }
  return {
    ctx,
    domain: options.domain,
    layer,
    dir: `${dir}/${layer}`,
    namespace: `${ctx.project}.${options.domain}.${layer}`,
  };
}

/**
 * Writes a template folder into a layer and drops the layer's `.gitkeep`. An existing file stops
 * the run, and a run that stops writes nothing.
 */
export function writeToLayer(
  tree: Tree,
  templatesDir: string,
  target: LayerTarget,
  vars: Record<string, unknown>,
): string[] {
  const written = generateFiles(tree, templatesDir, target.dir, {
    ...vars,
    namespace: target.namespace,
  });
  dropGitkeep(tree, target.dir);
  return written;
}
