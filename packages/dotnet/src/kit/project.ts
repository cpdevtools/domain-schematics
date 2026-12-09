import { SchematicsException, type Tree } from '@angular-devkit/schematics';
import { cliName } from './cli-name';
import { isLayer, LAYERS, type Layer } from './layers';
import { isNamespace, projectDir, projectName, workspace, type DotnetDomainsConfig } from './workspace';

/** What every schematic that works inside a project starts from. */
export interface ProjectContext {
  readonly config: DotnetDomainsConfig;
  /** `Acme.Orders.Integrations` */
  readonly project: string;
  /** `projects/Acme.Orders.Integrations/src` */
  readonly srcDir: string;
}

/**
 * The workspace and a library project: the root library, or `<root>.<name>`. Throws when the
 * project doesn't exist, naming the command that creates it.
 */
export function projectContext(tree: Tree, name?: string): ProjectContext {
  const config = workspace(tree);
  if (name !== undefined && name !== '' && !isNamespace(name)) {
    throw new SchematicsException(`"${name}" is not a project name: PascalCase, e.g. Integrations.`);
  }
  const project = projectName(config, name || undefined);
  const srcDir = `${projectDir(config, project)}/src`;
  if (!tree.exists(`${srcDir}/${project}.csproj`)) {
    throw new SchematicsException(
      `No project ${project} in ${config.projects}/. Create it with \`${cliName()} library${name ? ` ${name}` : ''}\`.`,
    );
  }
  return { config, project, srcDir };
}

/** A domain name: PascalCase, dotted for a nested domain (`ProductTypes.Wire`). */
export function assertDomainName(name: string): void {
  if (!isNamespace(name)) {
    throw new SchematicsException(
      `"${name}" is not a domain name: PascalCase, dotted for a nested domain (Catalog, ProductTypes.Wire).`,
    );
  }
  const layer = name.split('.').find((s) => isLayer(s));
  if (layer) {
    throw new SchematicsException(`"${name}" has a layer name (${layer}) in it.`);
  }
}

/** `src/ProductTypes/Wire` for `ProductTypes.Wire`. */
export function domainDir(ctx: ProjectContext, domain: string): string {
  return `${ctx.srcDir}/${domain.split('.').join('/')}`;
}

/** Whether a folder holds anything. */
export function hasContent(tree: Tree, dir: string): boolean {
  const entry = tree.getDir(dir);
  return entry.subfiles.length > 0 || entry.subdirs.length > 0;
}

/** The layers a domain has on disk, in table order. */
export function layersOf(tree: Tree, dir: string): Layer[] {
  return LAYERS.filter((layer) => hasContent(tree, `${dir}/${layer}`));
}

/** A layer name in any case (`model`, `Model`), as the layer; throws when it isn't one. */
export function parseLayer(value: string): Layer {
  const match = LAYERS.find((l) => l.toLowerCase() === value.trim().toLowerCase());
  if (!match) {
    throw new SchematicsException(`"${value}" is not a layer. The layers are ${LAYERS.join(', ')}.`);
  }
  return match;
}

/** The placeholder that keeps an empty layer folder in git. */
export const GITKEEP = '.gitkeep';

/** Creates a layer folder, with a `.gitkeep` until something else is in it. */
export function createLayer(tree: Tree, dir: string, layer: Layer): string {
  const layerDir = `${dir}/${layer}`;
  if (!hasContent(tree, layerDir)) tree.create(`${layerDir}/${GITKEEP}`, '');
  return layerDir;
}

/** Removes a layer's `.gitkeep` once something else is in the folder. */
export function dropGitkeep(tree: Tree, layerDir: string): void {
  const keep = `${layerDir}/${GITKEEP}`;
  const dir = tree.getDir(layerDir);
  if (tree.exists(keep) && dir.subfiles.length + dir.subdirs.length > 1) tree.delete(keep);
}

/** A type name: PascalCase (`ProductService`). */
export function assertTypeName(name: string): void {
  if (!/^[A-Z][A-Za-z0-9_]*$/.test(name)) {
    throw new SchematicsException(`"${name}" is not a type name: PascalCase, e.g. ProductService.`);
  }
}
