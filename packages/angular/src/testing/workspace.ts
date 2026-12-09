import { HostTree, type Rule, type Tree } from '@angular-devkit/schematics';
import { SchematicTestRunner } from '@angular-devkit/schematics/testing';
import { parseJson } from '@cpdevtools/ts-dev-utilities/json';
import { join } from 'node:path';
import { firstValueFrom } from 'rxjs';
import { ngAdd } from '../schematics/ng-add';

const runner = new SchematicTestRunner(
  '@cpdevtools/angular-schematics',
  // The built collection: the schematics run as published (the test script builds first).
  join(__dirname, '../../dist/collection.json'),
);

/** Runs a rule against a tree, as the engine would. */
export async function run(rule: Rule, tree: Tree): Promise<Tree> {
  return firstValueFrom(runner.callRule(rule, tree));
}

/** Runs a schematic of the collection by name, with its schema's defaults, as the CLI would. */
export function runSchematic(name: string, options: object, tree: Tree): Promise<Tree> {
  return runner.runSchematic(name, options, tree);
}

export interface FakeWorkspaceOptions {
  /** Package name prefix of the fake workspace's packages. */
  scope?: string;
  prefix?: string;
  /** Run `ng add` on it (default true). */
  installed?: boolean;
  /** The folders, as `ng add` is given them (default `apps`, `packages`, `libs`). */
  apps?: string;
  packages?: string;
  libs?: string;
  /** The app's project in one `angular.json` at the root, instead of one in the app's folder. */
  rootAngularJson?: boolean;
}

/**
 * A pnpm workspace with one Angular app (`apps/web`, or `web` in the given apps folder), as
 * `ng new` plus the workspace files leave it, before any domain package exists.
 */
export async function fakeWorkspace(options: FakeWorkspaceOptions = {}): Promise<Tree> {
  const scope = options.scope ?? '@acme/';
  const prefix = options.prefix ?? 'acme';
  const folder = (dir: string | undefined, fallback: string) =>
    (dir ?? fallback).replace(/\/+$/, '');
  const apps = folder(options.apps, 'apps');
  const packages = folder(options.packages, 'packages');
  const libs = folder(options.libs, 'libs');
  const app = `${apps}/web`;
  const up = '../'.repeat(app.split('/').length);
  const tree = new HostTree();
  const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
  tree.create(
    'package.json',
    json({
      name: 'acme-workspace',
      version: '0.0.0-MAIN',
      private: true,
      scripts: { build: 'devutil run build', test: 'devutil run test' },
      devDependencies: {
        '@angular/cli': '^22.1.8',
        prettier: '^3.8.1',
        typescript: '~6.0.2',
      },
      license: 'MIT',
      type: 'module',
    }),
  );
  tree.create(
    'pnpm-workspace.yaml',
    `packages:\n  - '${apps}/*'\n  - '${libs}/*'\n  - '${packages}/*'\n`,
  );
  tree.create(
    'tsconfig.json',
    `{
  "compilerOptions": {
    "target": "ES2022",
    // comments survive edits
    "strict": true,
    "paths": {}
  },
  "exclude": ["node_modules", "dist", "${packages}"]
}
`,
  );
  tree.create(
    `${app}/package.json`,
    json({
      name: `${scope}web`,
      version: '0.0.0-MAIN',
      private: true,
      scripts: { start: 'ng serve', build: 'ng build', test: 'ng test' },
      dependencies: {
        '@angular/common': '^22.1.0',
        '@angular/core': '^22.1.0',
        '@angular/router': '^22.1.0',
        '@ngrx/signals': '^22.0.1',
        rxjs: '^7.8.0',
        tslib: '^2.3.0',
      },
      devDependencies: {
        '@angular/build': '^22.1.8',
        '@angular/cli': '^22.1.8',
        '@angular/compiler-cli': '^22.1.0',
        'angular-eslint': '^22.5.0',
        jsdom: '^28.0.0',
        typescript: '~6.0.2',
        'typescript-eslint': '^8.69.0',
        vitest: '^4.0.8',
      },
    }),
  );
  // In the app's folder its paths are relative to it; at the root they name the app's folder.
  const at = options.rootAngularJson ? `${app}/` : '';
  tree.create(
    options.rootAngularJson ? 'angular.json' : `${app}/angular.json`,
    json({
      version: 1,
      cli: { packageManager: 'pnpm' },
      projects: {
        web: {
          projectType: 'application',
          root: options.rootAngularJson ? app : '',
          sourceRoot: `${at}src`,
          prefix,
          architect: {
            build: {
              builder: '@angular/build:application',
              options: { browser: `${at}src/main.ts`, tsConfig: `${at}tsconfig.app.json` },
            },
            serve: {
              builder: '@angular/build:dev-server',
              options: { prebundle: { exclude: [] } },
            },
            test: { builder: '@angular/build:unit-test' },
          },
        },
      },
    }),
  );
  tree.create(`${app}/tsconfig.json`, json({ extends: `${up}tsconfig.json`, files: [] }));
  tree.create(
    `${app}/tsconfig.spec.json`,
    json({ extends: './tsconfig.json', compilerOptions: { paths: {} } }),
  );
  tree.create(
    `${app}/src/main.ts`,
    "import { bootstrapApplication } from '@angular/platform-browser';\n",
  );
  tree.create(
    `${app}/src/app/app.config.ts`,
    `import { type ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [provideRouter(routes)],
};
`,
  );
  tree.create(
    `${app}/src/app/app.routes.ts`,
    "import type { Routes } from '@angular/router';\n\nexport const routes: Routes = [];\n",
  );
  tree.create('.prettierrc', json({ singleQuote: true, printWidth: 100 }));
  if (options.installed === false) return tree;
  return run(
    ngAdd({
      scope,
      prefix,
      apps: options.apps,
      packages: options.packages,
      libs: options.libs,
      skipInstall: true,
    }),
    tree,
  );
}

/** The tree's files under a folder, sorted, without the leading slash. */
export function filesUnder(tree: Tree, dir: string): string[] {
  const files: string[] = [];
  tree.getDir(dir).visit((path) => files.push(path.replace(/^\//, '')));
  return files.sort();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readJsonFile<T = any>(tree: Tree, path: string): T {
  return parseJson(tree.readText(path)) as T;
}
