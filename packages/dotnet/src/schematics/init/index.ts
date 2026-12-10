import {
  chain,
  SchematicsException,
  type Rule,
  type SchematicContext,
  type Tree,
} from '@angular-devkit/schematics';
import {
  CONFIG_KEY,
  DEFAULT_CONFIG,
  SERVICE_SEGMENT,
  VERSIONS,
  cliName,
  commonNamespace,
  ensureLines,
  generateFiles,
  isNamespace,
  layerRules,
  readJsonIfExists,
  upsertJson,
  type DotnetDomainsConfig,
} from '../../kit';
import { format, templates } from '../common';

export interface InitOptions {
  rootNamespace?: string;
  projects?: string;
  framework?: string;
}

/** What `init` adds to the root `.gitignore`, in the form `dotnet new gitignore` writes. */
export const GITIGNORE_LINES = ['[Bb]in/', '[Oo]bj/'];

/**
 * Sets up the workspace: the `dotnetDomains` config in the root `package.json`, the shared build
 * settings, central package versions, the NuGet sources, the editor config, CSharpier, the test
 * runner and the boundary rules. A file that already exists is left as it is.
 */
export function init(options: InitOptions): Rule {
  return chain([
    (tree: Tree, context: SchematicContext) => {
      const config = resolveConfig(tree, options);
      upsertJson<Record<string, unknown>>(tree, 'package.json', { private: true }, (pkg) => {
        pkg[CONFIG_KEY] = config;
      });

      const written = new Set(
        generateFiles(
          tree,
          templates(__dirname),
          '/',
          {
            ...config,
            ...VERSIONS,
            serviceSegment: SERVICE_SEGMENT,
            rules: layerRules(config.rootNamespace, SERVICE_SEGMENT),
          },
          { skipExisting: true },
        ),
      );
      const kept = expectedFiles(config).filter((f) => !written.has(f));
      ensureLines(tree, '.gitignore', GITIGNORE_LINES);

      context.logger.info(
        `.NET domains: root namespace "${config.rootNamespace}", projects in ${config.projects}/, ${config.framework}. ` +
          `Change the "${CONFIG_KEY}" block in package.json if that is wrong.`,
      );
      if (kept.length > 0) {
        context.logger.info(
          `Kept as they are: ${kept.map((f) => f.replace(/^\//, '')).join(', ')}.`,
        );
      }
    },
    format(),
  ]);
}

export default init;

/** The files `init` writes, as tree paths. */
export function expectedFiles(config: DotnetDomainsConfig): string[] {
  return [
    '/.config/dotnet-tools.json',
    '/.copilotignore',
    '/.editorconfig',
    '/Directory.Build.props',
    '/Directory.Packages.props',
    '/global.json',
    '/nuget.config',
    `/${config.projects}/config.nsdepcop`,
  ];
}

function resolveConfig(tree: Tree, options: InitOptions): DotnetDomainsConfig {
  const root = readJsonIfExists<Record<string, unknown>>(tree, 'package.json') ?? {};
  const existing = (root[CONFIG_KEY] ?? {}) as Partial<DotnetDomainsConfig>;
  const projects = options.projects ?? existing.projects ?? DEFAULT_CONFIG.projects;
  const rootNamespace =
    options.rootNamespace ?? existing.rootNamespace ?? inferRootNamespace(tree, projects);
  if (!rootNamespace) {
    throw new SchematicsException(
      `No projects in ${projects}/ to take the root namespace from. Give it: \`${cliName()} init Acme.Orders\`.`,
    );
  }
  if (!isNamespace(rootNamespace)) {
    throw new SchematicsException(
      `"${rootNamespace}" is not a namespace: dotted PascalCase names, e.g. Acme.Orders.`,
    );
  }
  return {
    rootNamespace,
    projects,
    framework: options.framework ?? existing.framework ?? DEFAULT_CONFIG.framework,
  };
}

/** The namespace the existing project files under `projects/` share. */
function inferRootNamespace(tree: Tree, projects: string): string | undefined {
  const names: string[] = [];
  tree.getDir(projects).visit((path) => {
    if (path.includes('/node_modules/') || path.includes('/bin/') || path.includes('/obj/')) return;
    const m = /\/([^/]+)\.csproj$/.exec(path);
    if (m) names.push(m[1]);
  });
  const common = commonNamespace(names);
  return common && isNamespace(common) ? common : undefined;
}
