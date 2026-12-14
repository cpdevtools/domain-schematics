<!-- Copied from packages/git-flow/README.md by tools/sync-docs.ts. Edit that file, then run the sync. -->

# @cpdevtools/git-flow-schematics

Schematics that put a repo on [git-flow](https://github.com/cpdevtools/git-flow), whatever it
holds: a .NET service, a library, an Angular app, a stack. `init` writes the repo's files; `github`
creates the repo on GitHub with the settings git-flow needs. Collections for a kind of repo or an
organization build on them (IdealSupply's `init` is this one's, plus its defaults and the .NET
parts). Written with [`@cpdevtools/schematics-kit`](kit.md).

```sh
mkdir orders && cd orders
pnpm dlx @cpdevtools/git-flow-schematics init orders --owner acme
pnpm install
git init -b main && git add -A && git commit -m "chore: git-flow setup"
pnpm exec git-flow-schematics github --dry-run   # what it will change
pnpm exec git-flow-schematics github
```

`git-flow-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]` runs a schematic
at the workspace root; `git-flow-schematics <schematic> --help` prints its arguments and options.

## `init`

`init [<repo>] --owner <owner>` writes what git-flow needs. A file that already exists is left as
it is; `package.json`, `pnpm-workspace.yaml`, `.gitignore` and `.prettierignore` only gain what
they are missing, so running it again changes nothing. It works in an empty folder.

The tooling's versions are the exception: running `init` again also brings a repo's tooling up.

- **Versions.** A tooling devDependency in `package.json`, or an entry of an existing
  `.publish/deps.yml` (`npm` and `github-actions`), that names an older version than `init`'s is
  raised to it, and so is an older pnpm in `packageManager`. A newer one stays, and so does
  anything that isn't a plain version (`workspace:*`, `catalog:`, a range, a commit SHA, a
  `packageManager` pinned with a hash). `deps.yml` gains no entries: what it doesn't list isn't
  pinned.
- **syncpack 14's commands.** With syncpack 14 or later, a script or wireit command that is exactly
  `syncpack list-mismatches` or `syncpack fix-mismatches` becomes `syncpack lint` or `syncpack fix`.
- **The schema.** `.syncpackrc.yml`'s schema URL moves to the new syncpack's.

Then run `pnpm fix` (or `devutil dep-versions fix .publish/deps.yml`) and `pnpm install`, so the
projects' own `package.json` files and the lockfile follow.

| File                                                                               | What                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                                                                     | `0.0.0-MAIN`, name, metadata and `packageManager`; root scripts (`build`, `test`, `format`, `fix`, `check`, `clean`, `reset`, `gitflow`) and their tooling (git-flow, devutil, husky, prettier, syncpack, wireit); keys in syncpack's order |
| `pnpm-workspace.yaml`                                                              | The prerelease toolchain excluded from the release-age cutoff, by name                                                                                                                                                                      |
| `.publish/`                                                                        | `versions.yml` (`--version`, default `0.1.0-alpha.0`), `registries.yml` (`--registries`), `deps.yml`, `dev-local.yml`                                                                                                                       |
| `.github/workflows/`                                                               | Test, Create Release PR, Build, Pack & Publish, and the two cleanups                                                                                                                                                                        |
| `.npmrc`, `.prettierrc`, `.prettierignore`, `.syncpackrc.yml`, `.husky/pre-commit` | npm scopes (no token), formatting, package.json order, the pre-commit checks                                                                                                                                                                |
| `.gitignore`                                                                       | `node_modules/` and `.wireit/`, when missing                                                                                                                                                                                                |
| `.prettierignore`                                                                  | `pnpm-lock.yaml`, also in a file that was there: prettier would rewrite the lockfile pnpm writes                                                                                                                                            |

| Option         | Default                                                                                         |                                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `<repo>`       | The root package.json's repository, its name without the scope, the folder                      | The GitHub repo's name                                                                            |
| `--owner`      | The root package.json's repository                                                              | The GitHub user or organization                                                                   |
| `--scope`      | `@<owner>`, lower-cased                                                                         | The npm scope of the repo's packages; `.npmrc` maps it to GitHub Packages when it publishes there |
| `--registries` | `github-nuget` in a .NET workspace (a `dotnetDomains` block in package.json), else `github-npm` | Comma-separated: `github-npm`, `github-nuget`, `ghcr`, `npm`, `nuget`                             |
| `--version`    | `0.1.0-alpha.0`                                                                                 | The first version                                                                                 |

### Building on `init`

A collection that extends this one runs `init` with `externalSchematic`, then adds its own files.

- **Setup steps.** git-flow's actions set up Node and pnpm only. `setupSteps` adds steps before
  git-flow's action in Test and Build, Pack & Publish, and pins their actions in `deps.yml`:
  `setupSteps: [{ name: 'Setup .NET', uses: 'actions/setup-dotnet@v5', with: { 'dotnet-version': '11.x' } }]`.
  Their `with:` inputs are written single-quoted, so a version like `10.0` stays a string.
- **Scripts.** `init` only adds the scripts that are missing. Write your own versions (a
  `--workspace-concurrency=1` build, a `prepare` that also restores tools) before running it.
- **Registries and scopes.** Pass `registries` and `scope`.
- **Release-age exclusions.** `ensureReleaseAgeExclude(tree, names)` adds the collection's own
  prerelease packages to `pnpm-workspace.yaml`'s `minimumReleaseAgeExclude`, beside the toolchain's.

## `github`

`github [<repo>] [--owner <owner>] [--visibility private|internal|public]` puts the repo on GitHub
through the [gh CLI](https://cli.github.com) and its login. It reads GitHub and the local clone
first and lists what it will change; the changes run after that, and not at all with `--dry-run`.
What is already in place is left as it is, so it also checks a repo that exists.

1. Creates the repo when it doesn't exist (`--visibility`, default `private`); an existing repo
   keeps its own.
2. Adds `origin` when the clone has none, and pushes `main` when GitHub doesn't have it. Outside a
   git repo, before the first commit on `main`, or with `origin` pointing elsewhere, it says so and
   pushes nothing.
3. Makes `main` the default branch.
4. Actions: write workflow permissions, and allowed to create pull requests. Create Release PR
   needs both.
5. The ruleset "Protect release lines from deletion": the deletion rule, no bypass, on `main`,
   the maintenance lines and their release branches. Its patterns are `refs/heads/main`,
   `refs/heads/v*`, `refs/heads/release/main` and `refs/heads/release/v*`; a ruleset's `*` stops
   at `/`. So `v0`, `v3.0` and `release/v3.0` are covered, and a development branch (`feature/x`,
   `release/feature/x`) or a work branch named without a `/` (`Showroom-Fix`) stays deletable. A
   ruleset that is already there is left as it is.

Steps 4 and 5 may be refused by an organization's policy or the account's plan (rulesets on a
private repo need a paid plan); `github` reports that and goes on.

The changes run as a schematic task. A command line for a collection that runs `github` registers
its executor:

```ts
import { githubTaskExecutor } from '@cpdevtools/git-flow-schematics';
import { runCli } from '@cpdevtools/schematics-kit';

void runCli({ name: 'acme-schematics', collection, taskExecutors: [githubTaskExecutor] });
```
