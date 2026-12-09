import {
  chain,
  SchematicsException,
  type Rule,
  type SchematicContext,
  type Tree,
} from '@angular-devkit/schematics';
import {
  ASPNETCORE,
  SERVICE_SEGMENT,
  VERSIONS,
  cliName,
  ensurePackageVersion,
  ensureWorkspacePackages,
  generateFiles,
  layerPattern,
  projectDir,
  projectPackageName,
  readJsonIfExists,
  workspace,
} from '../../kit';
import { format, templates } from '../common';
import { registrationMethod } from '../library';

/**
 * The service, `projects/<Root>.Api/src/<Root>.Api.csproj`: an ASP.NET Core app with its OpenAPI
 * document, request validation, registrations checked at startup and the root library's services.
 * Its config.nsdepcop keeps it off every Data layer.
 */
export function service(): Rule {
  return chain([
    (tree: Tree, context: SchematicContext) => {
      const config = workspace(tree);
      const project = `${config.rootNamespace}.${SERVICE_SEGMENT}`;
      const dir = projectDir(config, project);
      if (tree.exists(`${dir}/src/${project}.csproj`)) {
        throw new SchematicsException(`${dir}/src/${project}.csproj already exists.`);
      }
      const openApiVersion = ASPNETCORE[config.framework];
      if (!openApiVersion) {
        throw new SchematicsException(
          `No Microsoft.AspNetCore.OpenApi version known for ${config.framework} (known: ${Object.keys(ASPNETCORE).join(', ')}).`,
        );
      }
      const library = tree.exists(
        `${projectDir(config, config.rootNamespace)}/src/${config.rootNamespace}.csproj`,
      )
        ? config.rootNamespace
        : undefined;
      const rootPackage = readJsonIfExists<{ name?: string }>(tree, 'package.json');
      // The library's package, so pnpm builds it before the service.
      const libraryPackage = library
        ? readJsonIfExists<{ name?: string }>(tree, `${projectDir(config, library)}/package.json`)
            ?.name
        : undefined;

      generateFiles(tree, templates(__dirname), dir, {
        project,
        projects: config.projects,
        library,
        registrationMethod: library ? registrationMethod(library) : '',
        packageName: projectPackageName(rootPackage?.name, project),
        dataPattern: layerPattern(config.rootNamespace, ['Data'], SERVICE_SEGMENT),
        dependencies: libraryPackage ? [libraryPackage] : [],
      });
      ensurePackageVersion(tree, 'Microsoft.AspNetCore.OpenApi', openApiVersion);
      ensurePackageVersion(tree, 'NsDepCop', VERSIONS.nsDepCop);
      ensureWorkspacePackages(tree, `${config.projects}/*`);

      context.logger.info(
        library
          ? `${project} uses ${library}. Run it with \`dotnet run --project ${dir}/src\`.`
          : `${project} has no library to use yet: \`${cliName()} library\` creates ${config.rootNamespace}; then reference it and call its ${registrationMethod(config.rootNamespace)}().`,
      );
    },
    format(),
  ]);
}

export default service;
