import { HostTree, type Tree } from '@angular-devkit/schematics';
import { SchematicTestRunner } from '@angular-devkit/schematics/testing';
import { parseJson } from '@cpdevtools/ts-dev-utilities/json';
import { join } from 'node:path';

export const runner = new SchematicTestRunner(
  '@cpdevtools/dotnet-schematics',
  // The built collection: the schematics run as published (the test script builds first).
  join(__dirname, '../../dist/collection.json'),
);

/** Runs a schematic of the collection by name, with its schema's defaults, as the CLI would. */
export function runSchematic(name: string, options: object, tree: Tree): Promise<Tree> {
  return runner.runSchematic(name, options, tree);
}

/** An empty pnpm workspace: a root package.json and nothing else. */
export function emptyWorkspace(): Tree {
  const tree = new HostTree();
  tree.create(
    'package.json',
    JSON.stringify({ name: 'acme-orders', version: '0.0.0-MAIN', private: true }, null, 2) + '\n',
  );
  return tree;
}

/** An empty csproj at `projects/<name>/src/<name>.csproj`. */
export function addProject(tree: Tree, name: string, projects = 'projects'): void {
  tree.create(`${projects}/${name}/src/${name}.csproj`, '<Project Sdk="Microsoft.NET.Sdk" />\n');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readJsonFile(tree: Tree, path: string): any {
  return parseJson(tree.readText(path));
}
