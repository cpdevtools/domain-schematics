<!-- Copied from packages/dotnet/README.md by tools/sync-docs.ts. Edit that file, then run the sync. -->

# @cpdevtools/dotnet-schematics

.NET schematics that create and maintain **domain-structured services**: projects split by domain,
each domain split into the layers `Model`, `Data`, `Feature`, `Api` and `Provide`, with the
boundaries between them checked at build time by [NsDepCop](https://github.com/realvizu/NsDepCop).
The .NET counterpart of [`@cpdevtools/angular-schematics`](angular.md), written with
[`@cpdevtools/schematics-kit`](kit.md).

## Install

```sh
pnpm add -D @cpdevtools/dotnet-schematics
pnpm exec dotnet-schematics init Acme.Orders   # the root namespace; inferred from existing projects when omitted
```

`dotnet-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]` runs a schematic at
the workspace root; `dotnet-schematics --help` lists them, `dotnet-schematics <schematic> --help`
prints a schematic's arguments and options.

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

| Layer   | May use                   |
| ------- | ------------------------- |
| Model   | nothing                   |
| Data    | Model                     |
| Feature | Data, Model               |
| Api     | Feature, Model            |
| Provide | Api, Feature, Data, Model |

The service project (`<root>.Api`) is not a layer: it may use Feature, Model, Api and Provide,
and no Data layer.

## Schematics

| Schematic                            | What it does                                                                                                                                                                                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`                               | The `dotnetDomains` config in the root `package.json`, and the workspace files below. A file that already exists is left as it is                                                                                                                                                   |
| `library [<Name>]`                   | A library project: `projects/<Project>/src/<Project>.csproj`, its `config.nsdepcop` and `package.json`. No name is the root library (`Acme.Orders`); `Integrations` is `Acme.Orders.Integrations`. `--packable false` for one that isn't published; `--description` says what it is |
| `domain <Name> --layers <Layer,...>` | A domain in the root library, or the one `--project Integrations` names: `src/<Name>/<Layer>/` for each layer named. Dotted names nest (`ProductTypes.Wire` is `src/ProductTypes/Wire/`). The layers are always named, never assumed                                                |
| `layer <Domain> <Layer>`             | A layer in an existing domain (`--project` as for `domain`)                                                                                                                                                                                                                         |
| `model <Domain> <Name>`              | A record in the domain's Model layer: `<Domain>/Model/<Name>.cs`                                                                                                                                                                                                                    |
| `service-class <Domain> <Name>`      | A service in the Feature layer with `[RegisterScoped]`, so it is in `Add<Project>()`; `--lifetime transient` or `singleton` for the others                                                                                                                                          |
| `endpoint <Domain> <Name>`           | `<Domain>/Api/<Name>Endpoints.cs`: `Map<Name>Endpoints()` on `IEndpointRouteBuilder` with its route group (`--route`, default `/<name-in-kebab-case>`) and tag. `--request` adds `Api/Requests/<Name>Request.cs`                                                                    |
| `service`                            | The service, `projects/<Root>.Api/src/<Root>.Api.csproj`: see below                                                                                                                                                                                                                 |
| `tests`                              | The tests project, `projects/<Root>.Tests/src/<Root>.Tests.csproj`: see below                                                                                                                                                                                                       |

What `init` writes:

| File                        | What                                                                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Directory.Build.props`     | Target framework, latest C#, nullable, implicit usings; vulnerable packages (NuGet audit, transitive) show as build warnings, and warnings never fail the build |
| `Directory.Packages.props`  | Central package versions, with NsDepCop                                                                                                                         |
| `nuget.config`              | nuget.org, with package source mapping                                                                                                                          |
| `.copilotignore`            | What Copilot leaves out: `node_modules/`, build outputs and lock files                                                                                          |
| `.editorconfig`             | C# style and formatting                                                                                                                                         |
| `.config/dotnet-tools.json` | CSharpier                                                                                                                                                       |
| `global.json`               | Microsoft.Testing.Platform as the test runner (xunit v3)                                                                                                        |
| `projects/config.nsdepcop`  | The layer table as NsDepCop rules for every domain under the root namespace                                                                                     |
| `.gitignore`                | `[Bb]in/` and `[Oo]bj/`, when missing                                                                                                                           |

What `library` writes:

| File                                       | What                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `projects/<Project>/src/<Project>.csproj`  | Root namespace, package id and description (or `IsPackable` false), XML docs, ASP.NET Core, `InternalsVisibleTo` the tests project, Injectio and NsDepCop as build-time references. A packable one embeds its symbols and sources in the assembly: `gitflow pack` publishes the `.nupkg` alone. A named one (`Integrations`) references the root library's project when there is one |
| `projects/<Project>/src/config.nsdepcop`   | Inherits `projects/config.nsdepcop`; rules for the project alone go here                                                                                                                                                                                                                                                                                                             |
| `projects/<Project>/package.json`          | `build`, `format`, `fix`, `git.pre-commit` and `github.actions.build`, and `github.actions.pack` (`gitflow pack`) when packable. Named from the root package's scope and the project without its first segment: `@acme/orders-integrations`. A named one has the root library's package as a `workspace:*` dependency, so pnpm builds the root library first                         |
| `projects/<Project>/release-artifacts.yml` | When packable: the `dotnet-lib` artifact git-flow builds, packs and publishes on release, to the first NuGet registry in `.publish/registries.yml` (`github-nuget` when there is none)                                                                                                                                                                                               |
| `Directory.Packages.props`                 | Injectio and NsDepCop versions, when missing                                                                                                                                                                                                                                                                                                                                         |
| `pnpm-workspace.yaml`                      | `projects/*`, when missing                                                                                                                                                                                                                                                                                                                                                           |

Injectio writes the project's registration method from the attributes on its classes:
`[RegisterScoped]` on a class in `Acme.Orders` puts it in `services.AddAcmeOrders()`.

Every project's `git.pre-commit` script formats its sources with CSharpier and stages the result:
the pre-commit hook `git-flow-schematics init` writes runs it in each project.

A new layer holds a `.gitkeep` so git keeps the folder; the schematics that add classes to a layer
remove it. A domain exists once it has a layer folder, so a folder holding only nested domains
(`ProductTypes/` with `Standard/` and `Wire/`) can still become one. New domains need no other
change: the layer rules and the Injectio registrations cover them as they are.

`model`, `service-class` and `endpoint` take `--project` like `domain`, and need the domain to
exist. A missing layer is created only after asking; without a terminal to ask on they stop and
name the `layer` command. They write files only: map the endpoints and call `Add<Project>()` where
the service starts.

What `service` writes:

| File                       | What                                                                                                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/<Root>.Api.csproj`    | Web SDK, not packable, XML docs, `Microsoft.AspNetCore.OpenApi`, NsDepCop, and the root library when there is one                                                                                 |
| `src/Program.cs`           | Registrations checked at startup in every environment (`ValidateOnBuild`, `ValidateScopes`), the OpenAPI document at `/openapi/v1.json`, request validation, and the root library's `Add<Root>()` |
| `src/config.nsdepcop`      | Its endpoints (`<Root>.Api.*`) and `Program.cs` (the global namespace) may not use a Data layer                                                                                                   |
| `src/appsettings.json`     | Logging levels and allowed hosts                                                                                                                                                                  |
| `package.json`             | `build`, `start`, `format`, `fix`, `git.pre-commit` and `github.actions.build`                                                                                                                    |
| `Directory.Packages.props` | `Microsoft.AspNetCore.OpenApi` (11.x) and NsDepCop, when missing                                                                                                                                  |

What `tests` writes:

| File                             | What                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/<Root>.Tests.csproj`        | xUnit v3, run by Microsoft.Testing.Platform (`global.json`); a reference to every project in `projects/`, and `Microsoft.AspNetCore.Mvc.Testing` when there is a service |
| `src/Support/ServiceTestHost.cs` | With libraries: their `Add<Project>()` registrations on a service provider that checks them when it is built; `Get<T>()` resolves from one scope, as in a request        |
| `src/RegistrationsTests.cs`      | With libraries: fails when a registered service cannot be built from the other registrations                                                                             |
| `src/Support/ApiTestHost.cs`     | With the service: the service's own `Program`, in memory, in the Production environment                                                                                  |
| `src/OpenApiDocumentTests.cs`    | With the service: it starts and serves `/openapi/v1.json`                                                                                                                |
| `package.json`                   | `build`, `test`, `format`, `fix`, `git.pre-commit`, `github.actions.build` and `github.actions.test`; the projects' packages as `workspace:*` dependencies               |
| `Directory.Packages.props`       | xunit.v3, and `Microsoft.AspNetCore.Mvc.Testing` (11.x), when missing                                                                                                    |

Run it after the projects it tests: projects created later are not added to it. With no projects it
has no tests, and `dotnet test` fails (exit code 8) until it has one.

The config:

```json
"dotnetDomains": {
  "rootNamespace": "Acme.Orders",
  "projects": "projects"
}
```

`init --projects <folder>` names another folder for the projects.

## The kit

The package exports what the schematics are written with, on top of `@cpdevtools/schematics-kit`:
the workspace config (`workspace(tree)`), the layer table (`LAYERS`, `layerMayUse`,
`layersDisallowed`), the NsDepCop patterns (`layerPattern`, `layerRules`) and `ensureLines` for
line-list files, `ensurePackageVersion` for `Directory.Packages.props`, `ensureWorkspacePackages`
for `pnpm-workspace.yaml`, the project names (`projectName`, `projectDir`, `projectPackageName`) and the project and domain
helpers (`projectContext`, `domainDir`, `layersOf`, `parseLayer`, `createLayer`).
