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
  TESTS_SEGMENT,
  VERSIONS,
  ensurePackageVersion,
  ensureWorkspacePackages,
  generateFiles,
  projectDir,
  projectPackageName,
  readJsonIfExists,
  workspace,
  type DotnetDomainsConfig,
} from '../../kit';
import { format, templates } from '../common';
import { registrationMethod } from '../library';

/**
 * The tests project, `projects/<Root>.Tests/src/<Root>.Tests.csproj`: xUnit v3 on Microsoft
 * Testing Platform, referencing every project in the workspace. With libraries it gets a host that
 * registers their services as the service does, and a test that every registration resolves; with
 * the service, a host that runs it in memory and a test that it serves its OpenAPI document.
 */
export function tests(): Rule {
  return chain([
    (tree: Tree, context: SchematicContext) => {
      const config = workspace(tree);
      const project = `${config.rootNamespace}.${TESTS_SEGMENT}`;
      const dir = projectDir(config, project);
      if (tree.exists(`${dir}/src/${project}.csproj`)) {
        throw new SchematicsException(`${dir}/src/${project}.csproj already exists.`);
      }
      const others = projectsOf(tree, config).filter((p) => p !== project);
      const serviceProject = `${config.rootNamespace}.${SERVICE_SEGMENT}`;
      const service = others.includes(serviceProject);
      const libraries = others.filter((p) => p !== serviceProject);
      const mvcTestingVersion = ASPNETCORE[config.framework];
      if (service && !mvcTestingVersion) {
        throw new SchematicsException(
          `No Microsoft.AspNetCore.Mvc.Testing version known for ${config.framework} (known: ${Object.keys(ASPNETCORE).join(', ')}).`,
        );
      }
      const rootPackage = readJsonIfExists<{ name?: string }>(tree, 'package.json');
      const dependencies = others
        .map((p) => readJsonIfExists<{ name?: string }>(tree, `${projectDir(config, p)}/package.json`)?.name)
        .filter((name): name is string => !!name);

      const vars = {
        project,
        references: others,
        service,
        registrationMethods: libraries.map(registrationMethod),
        packageName: projectPackageName(rootPackage?.name, project),
        dependencies,
      };
      generateFiles(tree, templates(__dirname), dir, vars);
      if (libraries.length > 0) generateFiles(tree, templates(__dirname, 'files-library'), dir, vars);
      if (service) generateFiles(tree, templates(__dirname, 'files-service'), dir, vars);
      ensurePackageVersion(tree, 'xunit.v3', VERSIONS.xunitV3);
      if (service) ensurePackageVersion(tree, 'Microsoft.AspNetCore.Mvc.Testing', mvcTestingVersion);
      ensureWorkspacePackages(tree, `${config.projects}/*`);

      context.logger.info(
        others.length > 0
          ? `${project} references ${others.join(', ')}. Run it with \`dotnet test --project ${dir}/src\`.`
          : `${project} has no projects to test yet, and \`dotnet test\` fails (exit code 8) until it has a test. Projects created later are not added to it: reference them in ${dir}/src/${project}.csproj.`,
      );
    },
    format(),
  ]);
}

export default tests;

/** The workspace's projects, `projects/<Project>/src/<Project>.csproj`, by name. */
function projectsOf(tree: Tree, config: DotnetDomainsConfig): string[] {
  return tree
    .getDir(config.projects)
    .subdirs.map(String)
    .filter((name) => tree.exists(`${projectDir(config, name)}/src/${name}.csproj`))
    .sort();
}
