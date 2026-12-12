import {
  chain,
  SchematicsException,
  type Rule,
  type SchematicContext,
  type Tree,
} from '@angular-devkit/schematics';
import { parse as parseYaml } from 'yaml';
import {
  TESTS_SEGMENT,
  VERSIONS,
  ensurePackageVersion,
  ensureWorkspacePackages,
  generateFiles,
  isNamespace,
  projectDir,
  projectName,
  projectPackageName,
  readJsonIfExists,
  workspace,
} from '../../kit';
import { format, templates } from '../common';

export interface LibraryOptions {
  name?: string;
  packable?: boolean;
  description?: string;
}

/**
 * A library project, `projects/<Project>/src/<Project>.csproj`: domains go in it with `domain`.
 * It references Injectio, which writes its `Add<Project>()` from the attributes on the classes,
 * and NsDepCop, which checks the layer rules; its config.nsdepcop inherits the workspace's.
 * A packable one also gets its release: the dotnet-lib artifact in `release-artifacts.yml`, the
 * `gitflow pack` script, and its symbols and sources embedded in the assembly. A named one
 * (`Integrations`) builds on the root library when there is one: it references its project and
 * has its package as a workspace dependency, so pnpm builds the root library first.
 */
export function library(options: LibraryOptions): Rule {
  return chain([
    (tree: Tree, context: SchematicContext) => {
      const config = workspace(tree);
      if (options.name !== undefined && !isNamespace(options.name)) {
        throw new SchematicsException(
          `"${options.name}" is not a project name: PascalCase, e.g. Integrations.`,
        );
      }
      const project = projectName(config, options.name);
      const dir = projectDir(config, project);
      if (tree.exists(`${dir}/src/${project}.csproj`)) {
        throw new SchematicsException(`${dir}/src/${project}.csproj already exists.`);
      }
      const rootPackage = readJsonIfExists<{ name?: string; repository?: unknown }>(
        tree,
        'package.json',
      );
      const packable = options.packable ?? true;
      const rootLibrary =
        project !== config.rootNamespace &&
        tree.exists(
          `${projectDir(config, config.rootNamespace)}/src/${config.rootNamespace}.csproj`,
        )
          ? config.rootNamespace
          : undefined;
      const rootLibraryPackage = rootLibrary
        ? readJsonIfExists<{ name?: string }>(
            tree,
            `${projectDir(config, rootLibrary)}/package.json`,
          )?.name
        : undefined;
      const description = options.description?.trim() || undefined;

      generateFiles(tree, templates(__dirname), dir, {
        project,
        projects: config.projects,
        packable,
        description,
        xmlDescription: description === undefined ? undefined : escapeXml(description),
        projectUrl: projectUrl(rootPackage?.repository),
        packageName: projectPackageName(rootPackage?.name, project),
        testsProject: `${config.rootNamespace}.${TESTS_SEGMENT}`,
        registrationMethod: registrationMethod(project),
        rootLibrary,
        dependencies: rootLibraryPackage ? [rootLibraryPackage] : [],
      });
      if (packable) {
        generateFiles(tree, templates(__dirname, 'files-packable'), dir, {
          project,
          registry: nugetRegistry(tree),
        });
      }
      ensurePackageVersion(tree, 'Injectio', VERSIONS.injectio);
      ensurePackageVersion(tree, 'NsDepCop', VERSIONS.nsDepCop);
      ensureWorkspacePackages(tree, `${config.projects}/*`);

      context.logger.info(
        `${project} is in ${dir}${rootLibrary ? ` and uses ${rootLibrary}` : ''}. Its services register with ${registrationMethod(project)}(), which Injectio writes.`,
      );
    },
    format(),
  ]);
}

export default library;

/** The first NuGet registry in `.publish/registries.yml`, else `github-nuget`. */
export function nugetRegistry(tree: Tree): string {
  if (!tree.exists('.publish/registries.yml')) return 'github-nuget';
  const parsed = parseYaml(tree.readText('.publish/registries.yml')) as {
    registries?: Record<string, { type?: string } | null>;
  } | null;
  for (const [id, registry] of Object.entries(parsed?.registries ?? {}))
    if (registry?.type === 'nuget') return id;
  return 'github-nuget';
}

/** The repo's web address from the root package.json's `repository` (a string or `{ url }`), if it is an http(s) one. */
function projectUrl(repository: unknown): string | undefined {
  const url =
    typeof repository === 'string'
      ? repository
      : (repository as { url?: unknown } | undefined)?.url;
  if (typeof url !== 'string') return undefined;
  const web = url.replace(/^git\+/, '').replace(/\.git$/, '');
  return /^https?:\/\//.test(web) ? escapeXml(web) : undefined;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The method Injectio writes for a project: `Add` and the assembly name without dots. */
export function registrationMethod(project: string): string {
  return `Add${project.replace(/\./g, '')}`;
}
