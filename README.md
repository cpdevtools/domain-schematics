# domain-schematics

Schematics that create and maintain **domain-structured code**: code split by domain, each domain
split into the same layers, with the boundaries between them checked.

| Package                                              | What it is                                                                                                                                                                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@cpdevtools/angular-schematics`](packages/angular) | Angular domain packages: one pnpm package per domain, layered `provide`, `feature`, `ui`, `data`, `model`, with [Sheriff](https://github.com/softarc-consulting/sheriff) boundaries. Was `@cpdevtools/schematics` up to 0.1.1 |
| [`@cpdevtools/dotnet-schematics`](packages/dotnet)   | .NET services split by domain, each domain layered `Model`, `Data`, `Feature`, `Api`, `Provide`, with [NsDepCop](https://github.com/realvizu/NsDepCop) boundaries                                                             |
| [`@cpdevtools/schematics-kit`](packages/kit)         | What the collections are written with: file templates, JSON edits, names, formatting and prompts                                                                                                                              |

```sh
# Angular
pnpm add -D @cpdevtools/angular-schematics
pnpm exec angular-schematics init
ng g domain cart

# .NET
pnpm add -D @cpdevtools/dotnet-schematics
pnpm exec dotnet-schematics init Acme.Orders
```

Releases run through [git-flow](https://github.com/cpdevtools/git-flow). `pnpm build`, `pnpm test`,
`pnpm lint` and `pnpm typecheck` at the root run every package through `devutil`.
