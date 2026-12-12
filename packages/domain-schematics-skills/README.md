# @cpdevtools/domain-schematics-skills

Skills for [Claude Code](https://claude.com/claude-code), shipped as the `cpdevtools-schematics`
plugin.

| Skill        | What it is                                                                                |
| ------------ | ----------------------------------------------------------------------------------------- |
| `angular`    | `@cpdevtools/angular-schematics`: domain packages, their layers, moving code, Sheriff     |
| `dotnet`     | `@cpdevtools/dotnet-schematics`: domain-structured .NET services, NsDepCop, Injectio      |
| `repo-setup` | `@cpdevtools/git-flow-schematics`: a repository's git-flow files and its GitHub settings  |
| `kit`        | `@cpdevtools/schematics-kit` and the collections' kits: writing and extending collections |

Each skill is a short index. The detail is the packages' READMEs, the one place the schematics are
documented: `references/` holds a copy of each (`overview.md` is the repository's), shared by the
four skills, and nothing there is edited by hand. A package added to `packages/` with a README gets
a page without a change here.

```bash
pnpm sync.skills    # from the repository root: copy the READMEs in
pnpm test           # in this project: fail if the copies differ from the READMEs
```

The plugin is listed in the [cpdevtools marketplace](https://github.com/cpdevtools/ai-skills) and
installed from this folder on `release/main`, so it changes when a release does. It has no
`version` on purpose: with one, an installed copy would not update until the number changed. It
depends on `cpdevtools-gitflow`, whose skills cover what the generated release setup means.
