---
name: repo-setup
description: Putting a new or existing repository on cpdevtools git-flow with @cpdevtools/git-flow-schematics, `init` for the files (root package.json scripts and tooling, .publish/, the five workflows, .npmrc scopes, prettier, syncpack, husky) and `github` for the repository on GitHub (create it, push main, Actions permissions, the ruleset that protects release lines). Use when asked to create a repository that releases through git-flow, to add git-flow to one that exists, to check that a repository's GitHub settings are what git-flow needs, or when Create Release PR fails for lack of permissions. Use it in place of copying workflows and .publish files from another repository, or changing the GitHub settings by hand.
---

# A repository on git-flow

`@cpdevtools/git-flow-schematics` has two schematics: `init` writes the repository's files, and
`github` puts the repository on GitHub with the settings git-flow needs. The page under
`references/` is the package's own README, copied in. What the files mean once they are there is
the `cpdevtools-gitflow` plugin's subject (`cpdevtools-gitflow:workspace`, `:release`).

## 0. Applies when

Someone asks for a repository to be set up for git-flow releases, or to be created on GitHub for
it. `github` changes things outside the working folder: it can create a repository, push `main` and
change repository settings. Show its `--dry-run` output and get a go before the real run.

## Steps

```sh
mkdir orders && cd orders
pnpm dlx @cpdevtools/git-flow-schematics init orders --owner acme
pnpm install
git init -b main && git add -A && git commit -m "chore: git-flow setup"
pnpm exec git-flow-schematics github --dry-run   # what it will change
pnpm exec git-flow-schematics github
```

In a repository that exists, `init` runs the same way: it takes the owner and name from the root
`package.json`'s `repository` when they are not given.

## What to know

- **`init` only adds, except the tooling's versions.** A file that already exists is left as it
  is. `package.json`, `pnpm-workspace.yaml`, `.gitignore` and `.prettierignore` gain what they are
  missing, so it is safe on a repository that is partly set up. The one change it makes: an older
  tooling version in `package.json` or `.publish/deps.yml` is raised to `init`'s (with syncpack
  13's `list-mismatches`/`fix-mismatches` renamed to `lint`/`fix`). To bring a repository's tooling
  up, run `init` again, then `pnpm fix` and `pnpm install`.
- **A script it finds stays.** If the repository needs its own `build` or `prepare`, write it
  before running `init`.
- **Registries follow the workspace.** `github-nuget` in a .NET workspace (a `dotnetDomains` block),
  else `github-npm`; `--registries` names others.
- **The first version** is `0.1.0-alpha.0` unless `--version` gives another.
- **`.npmrc` holds scopes, never a token.**
- **`github` reads first and lists what it will change.** What is already in place is left alone,
  so it also checks a repository that exists. The Actions settings and the ruleset may be refused by
  an organization's policy or the account's plan: it reports that and goes on.
- **It pushes only `main`, and only to the matching `origin`.** Outside a git repository, before the
  first commit on `main`, or with `origin` pointing elsewhere, it says so and pushes nothing.

Every file `init` writes, every option, the five things `github` does and how a collection builds
on both: [git-flow.md](../../references/git-flow.md).

## Mistakes to avoid

- Copying `.github/workflows/` or `.publish/` from another repository. They drift; `init` writes
  the current ones.
- Running `github` without the dry run, or without a go.
- Adding a version-pinned entry to `minimumReleaseAgeExclude` (`@cpdevtools/git-flow@1.3.0`). It
  shadows every later version of that package. The list names packages.
- Putting an auth token in the committed `.npmrc`.
- Editing the version in `package.json`. It stays `0.0.0-MAIN`; the version is in
  `.publish/versions.yml` and is set with `gitflow version`.

## Check it

```bash
pnpm install && pnpm check                          # the pinned versions agree
pnpm exec git-flow-schematics github --dry-run      # "nothing to change on GitHub"
```
