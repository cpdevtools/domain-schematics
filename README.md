# domain-schematics

Schematics that create and maintain **domain-structured code**: code split by domain, each domain
split into the same layers, with the boundaries between them checked.

| Package                                                | What it is                                                                                                                                                                                                                       |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@cpdevtools/angular-schematics`](packages/angular)   | Angular domain packages: one pnpm package per domain, layered `provide`, `feature`, `ui`, `data`, `model`, with [Sheriff](https://github.com/softarc-consulting/sheriff) boundaries. Was `@cpdevtools/schematics` up to 0.1.1    |
| [`@cpdevtools/dotnet-schematics`](packages/dotnet)     | .NET services split by domain, each domain layered `Model`, `Data`, `Feature`, `Api`, `Provide`, with [NsDepCop](https://github.com/realvizu/NsDepCop) boundaries                                                                |
| [`@cpdevtools/git-flow-schematics`](packages/git-flow) | Any repo on [git-flow](https://github.com/cpdevtools/git-flow): the release setup, root scripts and tooling, and the GitHub repo with the settings git-flow needs. Collections for a kind of repo or an organization build on it |
| [`@cpdevtools/schematics-kit`](packages/kit)           | What the collections are written with: file templates, JSON edits, names, formatting and prompts                                                                                                                                 |

```sh
# Angular
pnpm add -D @cpdevtools/angular-schematics
pnpm exec angular-schematics init
ng g domain cart

# .NET
pnpm add -D @cpdevtools/dotnet-schematics
pnpm exec dotnet-schematics init Acme.Orders

# git-flow, in a new or existing repo
pnpm dlx @cpdevtools/git-flow-schematics init orders --owner acme
pnpm exec git-flow-schematics github
```

Releases run through [git-flow](https://github.com/cpdevtools/git-flow). `pnpm build`, `pnpm test`,
`pnpm lint` and `pnpm typecheck` at the root run every package through `devutil`.

## Skills for Claude Code

[`packages/domain-schematics-skills`](packages/domain-schematics-skills) is the
`cpdevtools-schematics` plugin for [Claude Code](https://claude.com/claude-code): one skill per
package, each an index over that package's README. The READMEs stay the documentation; after
changing one, `pnpm sync.skills` copies it into the plugin, and the project's test fails when a copy
is out of date.
