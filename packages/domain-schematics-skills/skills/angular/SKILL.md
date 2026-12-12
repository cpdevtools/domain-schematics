---
name: angular
description: Creating and changing Angular domain packages with @cpdevtools/angular-schematics, one pnpm package per domain, split into the layers provide, feature, ui, data and model, with Sheriff checking the boundaries. Covers `angular-schematics init`, every generator (`ng g domain`, layer, testing, featureset, feature-component, ui-component, store, store-feature, slot, worker, library, uses), `move` and `extract-domain` with their import rewriting, `publishable`, and the helpers a `sheriff.config.ts` is built from. Use before adding a domain, layer, component, store, slot, worker or library, before moving a file, folder or symbol between layers or packages, before making one domain import another, when a generator refuses (a missing layer, a cycle, a shared domain), when `check.boundaries` or Sheriff's ESLint rule rejects an import, or when making a package publishable. Use it in place of creating folders and barrels by hand, moving files with `git mv`, or editing `sheriff.config.ts`, `exports` and tsconfig `paths` yourself.
---

# Angular domain packages

`@cpdevtools/angular-schematics` creates and maintains the structure: the packages, their layers,
the barrels, the wiring into the apps, and the tables in `sheriff.config.ts`. The page under
`references/` is the package's own README, copied in: it is the detail, this is the index.

## 0. Applies when

The root `package.json` has a `domainPackages` block (`init` writes it), or
`@cpdevtools/angular-schematics` is a root devDependency. Run every schematic at the workspace root:
`ng g <schematic> …`, or the root script `pnpm run generate.<schematic> …`. In a workspace that
does not have the structure, don't introduce it unless asked.

## The model

- **One pnpm package per domain**, in the `packages` folder, named `<scope><domain>`. Its layers are
  folders, each an entry point: `<scope><domain>/<layer>`. Simple libraries, in `libs`, have no
  layers. The folders and the scope are in `domainPackages`.
- **A domain has only the layers it was given.** No generator creates a layer silently: it asks,
  and where it cannot ask (no terminal, which is how an agent runs it) it stops and names the
  command. Run that command first: `ng g layer <domain> <layer>`, or `ng g testing <domain>`.
  Name the layers the work needs, not all five; another is added when code for it arrives.
- **The layer rule** says what a layer may import:

  | Layer     | May import               |
  | --------- | ------------------------ |
  | `provide` | feature, ui, data, model |
  | `feature` | feature, ui, data, model |
  | `ui`      | ui, model                |
  | `data`    | data, model              |
  | `model`   | model                    |
  | `testing` | testing, data, model     |

  Every layer may also import simple libraries. `testing` is imported from `*.spec.ts` files only.

- **The domain rule: a domain's `package.json` dependencies say which domains it uses.** There is
  no table for it. `ng g uses <domain> <other>` adds the dependency after checking the rules: no
  cycle, and a shared domain uses shared domains only.
- **Imports follow where the files are.** A relative file path inside one module, the module's
  folder (its barrel) between modules of one package, `<scope><domain>/<layer>` between packages.
  A folder with its own `index.ts` is a module.
- **The generators keep the bookkeeping.** The layer barrels, the package's `exports`, the root
  tsconfig `paths`, each app's dependency and `prebundle.exclude`, and the `domains`,
  `featureModules` and `shared` tables of `sheriff.config.ts`.

## Generators

| To add                                      | Run                                                              |
| ------------------------------------------- | ---------------------------------------------------------------- |
| a domain                                    | `ng g domain <name> --layers <l,…> [--deps <d,…>] [--shared]`    |
| a layer, or the testing entry point         | `ng g layer <domain> <layer>`, `ng g testing <domain>`           |
| a simple library                            | `ng g library <name>`                                            |
| the domain's routes and `provideXFeature()` | `ng g featureset <domain>`                                       |
| a smart component                           | `ng g feature-component <name> <domain> [--routed] [--slot …]`   |
| a presentational component                  | `ng g ui-component <name> <domain> [--presenter]`                |
| a store, or a store feature                 | `ng g store <name> <domain> [--kind component]`, `store-feature` |
| a slot another domain fills                 | `ng g slot <name> <domain> [--lazy]`                             |
| a web worker                                | `ng g worker <name> <domain>`                                    |
| a dependency of one domain on another       | `ng g uses <domain> <other>`                                     |

Give every argument: without a terminal a missing one is not asked for. `--dry-run` lists the
changes without writing them, and `ng g <schematic> --help` lists the options. Positional arguments
need Angular CLI 22.2 or later at the root; on an older one pass them by name (`--name`,
`--domain`).

What each one writes, `--routed` and `--slot` sub-modules, and `init`:
[angular.md](../../references/angular.md).

## Moving code

Use `ng g move <from> <to>` for a file or folder, `--symbol <Name>` for one exported symbol between
two files, `--manifest <json>` for many moves at once, and `ng g extract-domain <name> <folder>` to
turn an app folder into a new domain. They rewrite every import of what moved to the specifier
Sheriff expects, fix the barrels, and then list each import the layer or domain rule still rejects.

- Run it with `--dry-run` first and read the report.
- A violation it lists is work left to do, usually a type a `ui` file needs from `data`, which
  belongs in `model`. Move that too; don't loosen the rules.
- `extract-domain` creates all five layers unless `--layers` names the ones wanted.

The rules it applies to barrels, cycles and packages still being converted are in the `move`
section of [angular.md](../../references/angular.md#move).

## Publishable packages

`ng g publishable <name>` adds what git-flow's release needs (ng-packagr files per layer, the build
and pack scripts, the artifact). **One rule changes:** between two layers of a publishable package
the entry point is used (`<scope><domain>/data`), never a relative path, and `move` keeps to that
from then on. See [angular.md](../../references/angular.md#publishable).

## Mistakes to avoid

- Passing all five layers to `domain` to be safe. Empty layers are noise; add a layer when it is
  needed.
- Creating a layer folder, a barrel line, an `exports` entry or a `sheriff.config.ts` line by hand.
  The generators write all of them together; a hand edit leaves one out.
- Looking for a `uses` table in `sheriff.config.ts`. It is gone: the dependency in the domain's
  `package.json` is the declaration, and a shared domain needs it too.
- Answering a refused generator by passing a different layer, or by creating the folder. Add the
  layer with its command.
- Moving files with `git mv` and fixing imports by search and replace.
- Importing a package by a relative path that leaves it, or a layer's file past its barrel.
- Importing `testing` outside a spec.
- Making a shared domain use a business domain, or closing a cycle. The lower domain declares a
  slot (`ng g slot`) and the higher one fills it.
- Calling the work done on the generator's output alone. Run the checks.

## Check it

```bash
pnpm run check.boundaries    # sheriff verify, over every entry point, workers included
```

Then the workspace's typecheck, lint and tests. Sheriff's ESLint rule reports the same boundaries
per file, so lint has to be clean too.
