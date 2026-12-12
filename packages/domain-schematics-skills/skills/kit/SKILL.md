---
name: kit
description: Writing or changing a schematic, or a whole collection, on @cpdevtools/schematics-kit and the kits of the cpdevtools collections (@cpdevtools/angular-schematics/kit, @cpdevtools/dotnet-schematics, @cpdevtools/git-flow-schematics). Covers `runCli` and how it reads arguments, flags and `--help`, file templates with `generateFiles`, JSON edits that keep comments, `formatFiles`, prompts that refuse without a terminal, tasks and their executors, a collection that extends another, and running another collection's `init` with setup steps. Use when adding a schematic to a collection, when building an organization's or a product's collection on the cpdevtools ones, when a schematic's command line misreads an argument or an option, when generated files come out unformatted, or when a schematic must change something outside the files. Use it in place of raw @angular-devkit/schematics rules, string edits of JSON, or a hand-written argument parser.
---

# Writing schematics on the kit

`@cpdevtools/schematics-kit` is what the cpdevtools collections are written with, over
`@angular-devkit/schematics`. Each collection adds its own helpers and re-exports the kit. The pages
under `references/` are the packages' own READMEs, copied in.

## 0. Applies when

The package being worked on depends on `@cpdevtools/schematics-kit` or on one of the collections,
and has a `collection.json`. For running schematics, not writing them, use the other skills of this
plugin.

## Where things are

| Need                                                          | Package, and its page                                                                   |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| the command line, templates, JSON, names, formatting, prompts | `@cpdevtools/schematics-kit`: [kit.md](../../references/kit.md)                         |
| Angular workspace, packages, Sheriff config, ts-morph moves   | `@cpdevtools/angular-schematics/kit`: [angular.md](../../references/angular.md#the-kit) |
| .NET workspace, layers, NsDepCop patterns, package versions   | `@cpdevtools/dotnet-schematics`: [dotnet.md](../../references/dotnet.md#the-kit)        |
| a repo's git-flow files, the GitHub task and its executor     | `@cpdevtools/git-flow-schematics`: [git-flow.md](../../references/git-flow.md)          |

## How the collections are written

- **A schematic is a `chain` whose last rule formats.** `formatFiles` runs the workspace's own
  prettier over the files the run created or changed, and nothing else.
- **Templates are a `files/` folder beside the schematic**, copied with `generateFiles`: `__name__`
  in a path is a variable, a `.template` suffix is dropped, content is the devkit's `<%= %>` syntax.
  An existing file stops the run unless `skipExisting` or `overwrite` is passed.
- **Running it again changes nothing.** Add what is missing and leave what is there: `skipExisting`,
  `upsertJson`, `ensureLines`, `??=` on a manifest's keys.
- **JSON is edited, not rewritten.** `updateJson` keeps comments, key order and formatting.
- **Never do silently what the user did not name.** Ask with `confirm`, and when `canPrompt()` is
  false stop with a `SchematicsException` that names the command to run.
- **Messages name the running command** through `commandName(fallback)`, so a collection that
  extends this one shows its own command.
- **Anything outside the files is a task.** The schematic reads, logs its plan and adds a task; the
  task runs after the files are written and never on a dry run. The command line registers the
  task's executor: `runCli({ name, collection, taskExecutors: [githubTaskExecutor] })`.

## The command line

`runCli({ name, collection })` gives a collection `<name> <schematic> [<arg>...] [--<option>
<value>...] [--dry-run]`.

- Positional arguments fill the schema options marked `"$default": { "$source": "argv", "index": n }`.
- Boolean options of the schema are flags: `--x`, `--x=false`, `--x false`, `--no-x`. A word after
  a flag is a positional argument.
- A value of `true`, `false` or a number reaches the schematic as that type, so a text option given
  a bare number (`--description 10.0`, `--description=10.0`) is refused: `must be string`.
- `<name> --help` lists the schematics with their descriptions; `--help` after a schematic prints
  its arguments and options from the schema. Write the schema's descriptions for that reader.

## Building on another collection

- `"extends"` in `collection.json` brings in another collection's schematics; the command's
  `--help` lists them with its own.
- To run another collection's schematic inside one of yours, use `externalSchematic`, then add your
  files. git-flow's `init` takes `setupSteps`, `registries` and `scope` for this, and
  `ensureReleaseAgeExclude(tree, names)` adds your own prerelease packages. Write your own root
  scripts before calling it: it only adds the missing ones.
- A collection that runs `github` registers `githubTaskExecutor`.

## Tests

The tests run the schematics against an in-memory tree (`src/testing/workspace.ts` in each
package), through the built collection: build before testing. Calling a rule directly skips the
schema's defaults; `runSchematic` applies them, as the command line does. Test both when a default
matters.

## Mistakes to avoid

- Writing a file with `tree.create` where a template belongs, or parsing and re-serializing JSON.
- A schematic that overwrites on a second run.
- Prompting without checking `canPrompt()`, or assuming a default where the user must choose.
- Running `gh`, `git` or an install inside the rule. It would also run on a dry run.
- Hard-coding the command's name in a message.
- Changing a schematic and not its README: the README is the documentation, and this plugin's
  references are copies of it (`pnpm sync.skills`, checked by the skills project's test).

## Check it

```bash
pnpm build && pnpm test && pnpm typecheck && pnpm lint
```
