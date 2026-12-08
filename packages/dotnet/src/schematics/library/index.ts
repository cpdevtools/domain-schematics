import {
  chain,
  SchematicsException,
  type Rule,
  type SchematicContext,
  type Tree,
} from '@angular-devkit/schematics';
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
}

/**
 * A library project, `projects/<Project>/src/<Project>.csproj`: domains go in it with `domain`.
 * It references Injectio, which writes its `Add<Project>()` from the attributes on the classes,
 * and NsDepCop, which checks the layer rules; its config.nsdepcop inherits the workspace's.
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
      const rootPackage = readJsonIfExists<{ name?: string }>(tree, 'package.json');

      generateFiles(tree, templates(__dirname), dir, {
        project,
        projects: config.projects,
        packable: options.packable ?? true,
        packageName: projectPackageName(rootPackage?.name, project),
        testsProject: `${config.rootNamespace}.${TESTS_SEGMENT}`,
        registrationMethod: registrationMethod(project),
      });
      ensurePackageVersion(tree, 'Injectio', VERSIONS.injectio);
      ensurePackageVersion(tree, 'NsDepCop', VERSIONS.nsDepCop);
      ensureWorkspacePackages(tree, `${config.projects}/*`);

      context.logger.info(
        `${project} is in ${dir}. Its services register with ${registrationMethod(project)}(), which Injectio writes.`,
      );
    },
    format(),
  ]);
}

export default library;

/** The method Injectio writes for a project: `Add` and the assembly name without dots. */
export function registrationMethod(project: string): string {
  return `Add${project.replace(/\./g, '')}`;
}
