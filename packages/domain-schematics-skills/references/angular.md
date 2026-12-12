<!-- Copied from packages/angular/README.md by tools/sync-docs.ts. Edit that file, then run the sync. -->

# @cpdevtools/angular-schematics

Angular schematics that create and maintain **domain packages**: one pnpm package per domain, split
into the layers `provide`, `feature`, `ui`, `data` and `model`, with module boundaries enforced by
[Sheriff](https://github.com/softarc-consulting/sheriff). The package holds the collection
(`ng g domain cart`), the kit it is built on (`@cpdevtools/angular-schematics/kit`) and the helpers a
workspace's `sheriff.config.ts` uses (`@cpdevtools/angular-schematics/sheriff`). It was
`@cpdevtools/schematics` up to 0.1.1.

## Install

```sh
pnpm add -D @cpdevtools/angular-schematics
pnpm exec angular-schematics init          # --scope @scope/ --prefix app, inferred when omitted
pnpm install                              # Sheriff and its ESLint plugin
```

`init` runs the collection's `ng-add` at the workspace root. It is a separate command because
`ng generate` refuses to run outside an Angular workspace, and a pnpm workspace with per-app
`angular.json` files has none at the root: `init` writes a minimal one, registered under
`cli.schematicCollections`, and from then on `ng g <schematic>` runs at the root. In a workspace
that already has a root `angular.json`, `ng add @cpdevtools/angular-schematics` does the same.

What `init` writes:

| Where                            | What                                                                                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json` `domainPackages`  | `scope` (what every package name starts with, `@scope/` or `@scope/product-`), `prefix`, the folders, `sheriffConfig` (the config file's path)             |
| `package.json` scripts           | `generate.<schematic>` for every generator, `check.boundaries` (`sheriff verify <entry points>`)                                                           |
| `package.json` `devDependencies` | `@softarc/sheriff-core` and `@softarc/eslint-plugin-sheriff`, when missing                                                                                 |
| `tsconfig.json`                  | The root `compilerOptions.paths`, where each new package is mapped; the file is created when missing                                                       |
| `angular.json`                   | The root workspace file with the collection registered                                                                                                     |
| `sheriff.config.ts`              | The modules and rules of the structure, from `domains`, `featureModules` and `shared`; which domain uses which is the domains' `package.json` dependencies |
| `tools/eslint-sheriff.mjs`       | Sheriff's rules as an ESLint fragment every package config spreads in                                                                                      |
| `.vscode/settings.json`          | Auto-imports use entry points; the workspace TypeScript is the one loaded                                                                                  |

The `ng` that runs at the root must be Angular CLI **22.2 or later**: 22.1 sorts positional options
by index and treats index 0 as unset, so `ng g feature-component <name> <domain>` hands the first
argument to `domain`. Add `@angular/cli` to the root `devDependencies` if a dependency hoists an
older one. On an older CLI, pass the options by name (`--name`, `--domain`).

The scope is inferred from the names the existing packages share (`@myrddraall/heroes-replay-stats-`
for a workspace whose packages are `…-common`, `…-shell`), else from the root package name. The
prefix comes from an app's `angular.json`. The folders are `apps`, `packages` and `libs` unless
`--apps`, `--packages` or `--libs` name others. Running `init` (or `ng add`) again keeps the
`domainPackages` block as it is, except for the options passed. Every app and package
`tsconfig.json` must extend the root one, so Sheriff finds its config through the `extends` chain.

The folders (`--apps`, `--packages`, `--libs`; `apps`, `packages` and `libs` by default) may be
nested, such as `src/apps` and `src/packages`; a leading `./` or a trailing slash is dropped. The
schematics find the packages through `pnpm-workspace.yaml`, so it must list each folder's packages
(`src/packages/*`). An app's project may sit in the app's own `angular.json` or in one at the root
holding every project: there the app's project is the one whose `root` is the app's folder
(`src/apps/web`), and that is where a new package's `prebundle.exclude` entry goes.

## Layout

```
apps/<app>/                an app
packages/<domain>/         a domain package, <scope><domain>
├─ index.ts                the main entry: VERSION and nothing else
├─ provide/                the featureset, routes, nav entries, slot registrations
├─ feature/                smart components, routed pages
│  └─ <page>/              a sub-module: a smart component loaded on its own
├─ ui/                     presentational components, pipes, slots
├─ data/                   stores, API access, workers
├─ model/                  types, constants, pure functions
└─ testing/                test doubles
libs/<name>/               a simple library: no layers
```

A domain has only the layers it needs. Each layer is an entry point of the package
(`<scope><domain>/<layer>`, its `index.ts`), and each may import:

| Layer     | May import               |
| --------- | ------------------------ |
| `provide` | feature, ui, data, model |
| `feature` | feature, ui, data, model |
| `ui`      | ui, model                |
| `data`    | data, model              |
| `model`   | model                    |
| `testing` | testing, data, model     |

Every layer may also import simple libraries. `testing` is imported from `*.spec.ts` files only.
The main entry imports nothing, a simple library imports simple libraries only, and an app's own
files may import anything. The table is the layer rule; the domain rule says which domains a domain
may reach at all: itself and the ones its `package.json` depends on (see
[The Sheriff helpers](#the-sheriff-helpers)).

## The schematics

Every schematic adds what it creates to the layer's `index.ts`, refuses a placement the rules
forbid (a dependency cycle between domains, a shared domain using a business one, a name that is not a layer), works
with `--dry-run`, and formats only the files it touched with the workspace's prettier.
`ng g <schematic> --help` lists every option of a schematic.

| Schematic                                                | Creates or changes                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain <name> --layers <l,…> [--deps] [--shared]`       | A domain package with exactly the layers named (asked for interactively when omitted; refused without a terminal): `package.json` with an `exports` entry per layer, main `index.ts` with `VERSION`, tsconfig and spec tsconfig, `angular.json` (ng-packagr build and unit-test targets), ESLint config, the root `paths`, every app's dependency, spec `paths` and `prebundle.exclude`, Sheriff's `domains` (and `shared`) |
| `library <name>`                                         | A simple library in `libs/<name>/`: `package.json`, `index.ts`, tsconfig, ESLint config, the root `paths`, the apps' wiring                                                                                                                                                                                                                                                                                                 |
| `layer <domain> <layer>`                                 | A layer in an existing domain: folder, `index.ts`, its `exports` entry and Sheriff line                                                                                                                                                                                                                                                                                                                                     |
| `testing <domain>`                                       | The domain's `testing` entry point for test doubles, which only `*.spec.ts` files may import                                                                                                                                                                                                                                                                                                                                |
| `featureset <domain>`                                    | `provide-<domain>-feature.ts` and `routes.ts` in `provide`, and `provide<Domain>Feature()` listed in each app's `app.config.ts` before `provideRouter`                                                                                                                                                                                                                                                                      |
| `feature-component <name> <domain>`                      | A smart component in `feature/[<path>/]<name>/` with a spec; `--store` adds a component store; `--routed` makes it a sub-module with a lazy route in `routes.ts`; `--slot <provideX> [--slot-domain <d>]` makes it a sub-module registered in the featureset (another domain's slot goes through the `uses` rules). Either creates the featureset if missing and lists it in the apps unless `--skip-apps`                  |
| `ui-component <name> <domain>`                           | A presentational component in `ui/[<path>/]<name>/` with a spec; `--presenter` adds `<name>.presenter.ts`                                                                                                                                                                                                                                                                                                                   |
| `store <name> <domain>`                                  | A `signalStore` in `data/<noun>/<name>.store.ts`: `--kind global` (default, `providedIn: 'root'`) or `component`                                                                                                                                                                                                                                                                                                            |
| `store-feature <name> <domain>`                          | `with-<name>.ts` in `data/<noun>/`                                                                                                                                                                                                                                                                                                                                                                                          |
| `slot <name> <domain>`                                   | A multi-provider token and `provide<Domain><Name>()` in `ui/<noun>/<name>.slot.ts`, taking a component; `--lazy` takes a loader (`() => import(...)`)                                                                                                                                                                                                                                                                       |
| `worker <name> <domain>`                                 | `<name>.worker.ts` and `start<Name>Worker()` in `data/<noun>/`, `tsconfig.worker.json`, the worker glob excluded from the package tsconfig, the typecheck step, Sheriff's entry point and `check.boundaries`                                                                                                                                                                                                                |
| `uses <domain> <uses>`                                   | Makes a domain depend on another (its `package.json` dependency) after checking the rules allow it: no cycle, no shared domain using a business one; the dependency goes in alphabetical place                                                                                                                                                                                                                              |
| `move <from> <to> [--symbol <name>] [--manifest <json>]` | Moves files, a folder, or an exported symbol, and rewrites every import (below)                                                                                                                                                                                                                                                                                                                                             |
| `extract-domain <name> <folder> [--layer] [--layers]`    | `domain` plus `move`: an app folder lands in one layer, exported from its barrel                                                                                                                                                                                                                                                                                                                                            |
| `publishable <name>`                                     | Makes a domain or library publishable through git-flow (below)                                                                                                                                                                                                                                                                                                                                                              |

No layer is ever created silently. `domain` makes exactly the layers it is told; a generator that
needs a layer the domain does not have asks before adding it, and without a terminal to ask on it
refuses and names the command (`ng g layer cart data`). `extract-domain` creates the target layer
(`--layer`, `feature` unless given) and the layers `--layers` names, which is all five unless it is
given. The layer's barrel exports what moved in: a file of the layer's own
module directly, and a sub-module (a folder with an `index.ts`, at any depth) through its own
barrel (`./pages/summary`), never one of its files.

The first spec a package gets adds its `test` and `github.actions.test` scripts: `ng test` fails
when it finds no spec, and the workspace runner skips a package without a `test` script.

`store`, `store-feature`, `worker` and `slot` put their file in a noun folder named after it;
`--path` names another. `store`, `store-feature` and `feature-component --store` add `@ngrx/signals`
to the package as a dev and peer dependency when it has none, at the version the workspace already
uses. A `--routed` component's route path is its name without a `-page` suffix; `--route` gives
another.

### `move`

`move` takes a file, a folder, or a symbol (`--from a.ts --to b.ts --symbol Name`), or a manifest
for many at once:

```json
{
  "files": { "apps/web/src/app/pages/replay": "packages/replays/feature/replay-page" },
  "symbols": [
    {
      "name": "ReplaySummary",
      "from": "packages/replays/data/replay.service.ts",
      "to": "packages/replays/model/replay-summary.ts"
    }
  ]
}
```

It loads the workspace's sources into an in-memory ts-morph project: the apps, packages and
libraries folders, and every other package `pnpm-workspace.yaml` lists (a `legacy/*` folder), never
a `node_modules` or `dist` folder. Before moving anything it finds every import of what moves: a
direct or relative one, one through a `tsconfig.json` path alias (`'cart-data'`), one of a barrel
that re-exports a name declared there, a re-export (`export { CartStore } from 'cart-data'`) and a
dynamic `import()`. After the moves it rewrites those
imports and every import in the moved files, and leaves the rest of the workspace as it is. A
target that is a generated empty barrel (`export {};`) gives way to the file moved onto it.

It rewrites imports to the specifier Sheriff expects: a relative file path within one module, the module's
folder (its barrel) between modules of one package, and `<scope><package>/<layer>` between
packages. Each named import is resolved to the file that declares it, so one import whose names now
live in two layers becomes two, each name keeping its `type` modifier, in the file's quote style.
A barrel or entry point is only used for a name it exports (directly, through `export *` or a named
re-export); any other name keeps the import it had, so the deep imports of an app that predates
Sheriff still compile after a move, and a later move puts them through the barrel once it exports
them. A value is never imported through a barrel that loads the importing file itself (it
re-exports it, or imports something that does): that is a cycle, and a class extending the value is
`undefined` when the module first loads. Such an import names the declaring file instead; Sheriff
reports it as a deep import until the module is split. Between packages, a name the layer's barrel
doesn't export goes through its sub-module's barrel (`<scope><package>/<layer>/<folder>`), as for a
library moved into a folder of a layer. A relative barrel export that now points outside its module
is dropped and reported (a re-export through a path alias is kept); the module a file moved into
exports it if the old one did. Dynamic imports (`loadComponent: () => import(...)`) get
the same treatment. Packages without layers (one still being converted) are left alone. Afterwards
it lists each import the layer or domain rule still rejects, usually a type a `ui` file needs from
`data`, which belongs in `model`.

Replayed over the replays step of heroes-replay-stats (81 files moved from the app, with the layer
and section barrels the hand conversion wrote in place first), 65 of the 67 files it touched end up
with exactly the hand conversion's imports; the other two are the route rewiring, which the hand
conversion added and `extract-domain` adds. That check runs with `HRS_DIR=<clone> pnpm test`.

### `publishable`

Inside the workspace a domain package is never built on its own: the apps compile it from source.
`publishable` adds what git-flow's release pipeline needs:

- `ng-package.json` at the package root (`dest: dist`) and in every layer, so each layer is a
  secondary entry point; every `feature` sub-module (a lazy page) gets one too, and an `exports`
  entry, so a consumer's route still loads just the page.
- `tsconfig.lib.json`: partial compilation, declarations, and every workspace dependency mapped to
  its built `dist/`.
- `github.actions.build` (`ng build`), `github.actions.pack` (`gitflow pack`), `ng-packagr` as a dev
  dependency, and a `release-artifacts.yml` with an `ng-lib` artifact (`directory: .`, `packDir:
dist`) for the first npm registry in `.publish/registries.yml` (`github-npm` when there is none;
  `--registry` names another). A library gets a `tsc` build and an `npm` artifact instead. Either
  way the package stops being `private`.

**One rule changes for a publishable package.** ng-packagr compiles each entry point with its own
`rootDir`, so a layer cannot import another layer relatively (`../data`): between two layers of a
publishable package the entry point is used (`@scope/cart/data`), and `publishable` rewrites the
existing imports. To keep one copy of the package in its own test build (two copies give NG0201,
distinct `InjectionToken`s), its `tsconfig.spec.json` maps the package's own name to its sources.
`move` keeps that policy for publishable packages from then on.

## Adopting it in an existing workspace

A workspace converted by hand (heroes-replay-stats) keeps its files; `init` reads what is there:
the scope and prefix from the packages and apps, and a `sheriff.config.ts` with `domains`,
`featureModules` and `shared` constants is edited in place, comments and all. What `init`
adds is the root `angular.json`, the `domainPackages` block, the `generate.*` scripts and the editor
settings; it leaves an existing `sheriff.config.ts` and `tools/eslint-sheriff.mjs` as they are.
`ng update @cpdevtools/angular-schematics` runs the same as a migration.

A `sheriff.config.ts` from before 0.1.2-alpha.31 has a `uses` table as well. The
`domain-rules-from-dependencies` migration, which `ng update` runs, gives each pair in it the
`package.json` dependency it lacks, lists what it added, then removes the table and passes
`domainRules` the packages folder instead.

## The kit

`@cpdevtools/angular-schematics/kit` is what the schematics are written with, in the shape of Nx's devkit
over `@angular-devkit/schematics`, for a workspace's own schematics:

| Function                                                                                                                  | What it does                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `names(name, prefix?)`                                                                                                    | Kebab, Pascal, camel and constant forms, and the selector                                                        |
| `workspace(tree)`                                                                                                         | The `domainPackages` config: scope, prefix, folders                                                              |
| `workspacePackages(tree, ws)`, `domainClosure(packages, pkg)`                                                             | The member packages (from `pnpm-workspace.yaml`), and a package's dependencies and theirs                        |
| `generateFiles(tree, templatesDir, target, vars)`                                                                         | Copies a template folder with substitutions (`__name__` in paths, `<%= %>` in content)                           |
| `readJson`, `updateJson(tree, path, fn)`, `writeJson`                                                                     | JSON and JSONC; `updateJson` keeps comments, key order and formatting                                            |
| `addExport(tree, indexFile, specifier)`                                                                                   | Adds a sorted `export * from` line                                                                               |
| `addPackageEntryPoint`, `addRootTsconfigPaths`, `writeSpecConfig`, `wireApps`                                             | The `exports` entry, the root `paths`, the spec tsconfig, the apps' wiring                                       |
| `editSheriffConfig(tree, ws, (c) => …)`                                                                                   | `setDomain`, `addDomainEntryPoint`, `addFeatureModule`, `addShared`, `setEntryPoint`, through the TypeScript AST |
| `formatFiles(tree)`                                                                                                       | The workspace's prettier over the files the run changed                                                          |
| `layerMayImport`, `readDomainRules`, `domainUses`, `domainMayUse`, `usesCycle`, `assertUsesAllowed`                       | The layer and domain rules, with which domain uses which read from the `package.json` dependencies               |
| `loadTsWorkspace`, `moduleOf`, `importSpecifier`, `normalizeImports`, `checkBoundaries`, `barrelExports`, `resolveImport` | The ts-morph side `move` is built on                                                                             |

The generic helpers in it (`names`, `generateFiles`, the JSON functions, `formatFiles`, `confirm`)
come from [`@cpdevtools/schematics-kit`](kit.md) and are re-exported here; the rest is Angular's.

The kit builds on [ts-dev-utilities](https://github.com/cpdevtools/ts-dev-utilities) for JSON editing
(`updateJsonText`) and the workspace patterns (`parseWorkspacePatterns`), and carries its own
TypeScript through ts-morph, independent of the workspace's version.

## The Sheriff helpers

`@cpdevtools/angular-schematics/sheriff` is what the generated `sheriff.config.ts` imports:

```ts
import {
  domainModules,
  domainRules,
  featureSubModules,
  layerRules,
  rootRule,
} from '@cpdevtools/angular-schematics/sheriff';

const domains: Record<string, readonly string[]> = {
  cart: ['provide', 'feature', 'ui', 'data', 'model'],
};
const featureModules: Record<string, readonly string[]> = { cart: ['cart-page'] };
const shared: string[] = ['common'];

export const config: SheriffConfig = {
  entryPoints: { web: 'apps/web/src/main.ts' },
  modules: {
    ...domainModules(domains),
    ...featureSubModules(featureModules),
    'libs/<lib>': ['type:lib'],
  },
  depRules: {
    root: rootRule,
    ...domainRules(domains, shared, 'packages'),
    ...layerRules(),
    noTag: ['noTag', 'root'],
  },
};
```

`domainRules(domains, shared, packagesDir)` lets a domain import itself, simple libraries and the
domains its `package.json` lists in `dependencies` or `peerDependencies`: the dependency is the one
place that says a domain uses another. A shared domain may depend on shared domains only, whatever
its `package.json` says. The rule reads the `package.json` files under `packagesDir` once per
workspace, finding the workspace from the paths Sheriff hands it, so it works wherever ESLint runs;
domains that depend on each other in a cycle fail the check, with the cycle named.

`domainModules` also tags the folders below a layer that have an `index.ts` of their own (Sheriff
makes a module of each) with the layer's tags, ten folders deep, or as deep as its third argument
says, so the domain and layer rules apply inside a layer too.

`layerRules(extra)` takes tags every layer may also import, for a package still being converted.
`testingInSpecs` is the rule that only `*.spec.ts` files may import a `testing` entry point.

## Development

`pnpm build`, `pnpm test`, `pnpm lint`, `pnpm typecheck` at the repository root (they run through
`devutil`). Tests run the schematic factories against an in-memory workspace
(`src/testing/workspace.ts`); the collection itself was exercised end to end in a fresh Angular 22
workspace: `init`, every generator, then typecheck, lint, `ng test`, `ng build` of the app and of
the publishable package, `sheriff verify` and the dev server.
