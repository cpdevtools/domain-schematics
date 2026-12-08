# @cpdevtools/dotnet-schematics

.NET schematics that create and maintain **domain-structured services**: projects split by domain,
each domain split into the layers `Model`, `Data`, `Feature`, `Api` and `Provide`, with the
boundaries between them checked at build time by [NsDepCop](https://github.com/realvizu/NsDepCop).
The .NET counterpart of [`@cpdevtools/angular-schematics`](../angular), written with
[`@cpdevtools/schematics-kit`](../kit).

## Install

```sh
pnpm add -D @cpdevtools/dotnet-schematics
pnpm exec dotnet-schematics init Acme.Orders   # the root namespace; inferred from existing projects when omitted
```

`dotnet-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]` runs a schematic at
the workspace root; `dotnet-schematics --help` lists them.

## Layout

```
Directory.Build.props        shared project settings
Directory.Packages.props     package versions
nuget.config                 the only one
projects/
├─ config.nsdepcop           the layer rules every project inherits
├─ Acme.Orders/              domain library
│  └─ src/
│     ├─ Catalog/            a domain
│     │  ├─ Model/           records and contracts, no dependencies
│     │  ├─ Data/            queries, database rows, HTTP clients
│     │  ├─ Feature/         services
│     │  ├─ Api/             endpoints and requests
│     │  └─ Provide/         registrations
│     └─ Shared/
├─ Acme.Orders.Api/          the service
└─ Acme.Orders.Tests/
```

Each layer may use itself and:

| Layer   | May use                    |
| ------- | -------------------------- |
| Model   | nothing                    |
| Data    | Model                      |
| Feature | Data, Model                |
| Api     | Feature, Model             |
| Provide | Api, Feature, Data, Model  |

The service project (`<root>.Api`) is not a layer; its own rules come with it.

## Schematics

| Schematic | What it does |
| --------- | ------------ |
| `init`    | The `dotnetDomains` config in the root `package.json`, and the workspace files below. A file that already exists is left as it is |

What `init` writes:

| File                        | What                                                                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Directory.Build.props`     | Target framework, latest C#, nullable, implicit usings; warnings and vulnerable packages (NuGet audit, transitive) fail the build |
| `Directory.Packages.props`  | Central package versions, with NsDepCop                                                                                    |
| `nuget.config`              | nuget.org, with package source mapping                                                                                     |
| `.editorconfig`             | C# style and formatting                                                                                                    |
| `.config/dotnet-tools.json` | CSharpier                                                                                                                  |
| `global.json`               | Microsoft.Testing.Platform as the test runner (xunit v3)                                                                   |
| `projects/config.nsdepcop`  | The layer table as NsDepCop rules for every domain under the root namespace                                                |
| `.gitignore`                | `[Bb]in/` and `[Oo]bj/`, when missing                                                                                      |

The config:

```json
"dotnetDomains": {
  "rootNamespace": "Acme.Orders",
  "projects": "projects",
  "framework": "net11.0"
}
```

## The kit

The package exports what the schematics are written with, on top of `@cpdevtools/schematics-kit`:
the workspace config (`workspace(tree)`), the layer table (`LAYERS`, `layerMayUse`,
`layersDisallowed`), the NsDepCop patterns (`layerPattern`, `layerRules`) and `ensureLines` for
line-list files.
