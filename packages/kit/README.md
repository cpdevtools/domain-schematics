# @cpdevtools/schematics-kit

What the cpdevtools schematics collections are written with, over `@angular-devkit/schematics`.
It holds what doesn't depend on the kind of workspace; each collection adds its own on top
(`@cpdevtools/angular-schematics/kit` re-exports this package with the Angular helpers).

| Function                                                           | What it does                                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `names(name, prefix?)`                                             | Kebab, Pascal, camel and constant forms, and the selector                                                    |
| `generateFiles(tree, templatesDir, target, vars)`                  | Copies a template folder with substitutions (`__name__` in paths, `<%= %>` in content); `skipExisting` writes only the missing files                       |
| `readJson`, `readJsonIfExists`, `updateJson(tree, path, fn)`, `writeJson`, `upsertJson` | JSON and JSONC; `updateJson` keeps comments, key order and formatting                   |
| `formatFiles(tree)`                                                | The workspace's prettier over the files the run changed                                                      |
| `canPrompt`, `confirm(question)`                                   | A yes/no question on an interactive terminal                                                                 |
| `runCli({ name, collection })` | A command line for a collection: `<name> <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`, run in the current folder; positional arguments fill the schema's `$source: argv` options. `--dry-run` and the schema's boolean options are flags (`--x`, `--x=false`, `--x false`, `--no-x`), so a word after one is a positional argument. `<name> --help` lists the schematics; `--help` after a schematic prints its arguments and options instead of running it. Resolves to the exit code |
| `SchematicsException`                                              | Re-exported from `@angular-devkit/schematics`                                                                |

It builds on [ts-dev-utilities](https://github.com/cpdevtools/ts-dev-utilities) for JSON editing
(`updateJsonText`) and case changes.
