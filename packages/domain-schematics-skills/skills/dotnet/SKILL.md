---
name: dotnet
description: Creating and changing domain-structured .NET services with @cpdevtools/dotnet-schematics, projects split by domain, each domain split into the layers Model, Data, Feature, Api and Provide, with NsDepCop checking the boundaries at build time and Injectio writing the registrations. Covers `dotnet-schematics init`, `library`, `domain`, `layer`, `model`, `service-class`, `endpoint`, `service` and `tests`, the files each writes, and what a collection built on it inherits. Use before adding a project, a domain, a layer, a record, a service class or endpoints, when setting up a new .NET service workspace, when a build reports NSDEPCOP01, when a schematic stops for a missing layer or project, or when a registration or an endpoint is missing at run time. Use it in place of `dotnet new`, hand-written .csproj files and folders, or package versions in a project file.
---

# .NET domain services

`@cpdevtools/dotnet-schematics` writes the workspace files, the projects and the classes of a
service split by domain. The page under `references/` is the package's own README, copied in: it is
the detail, this is the index.

## 0. Applies when

The root `package.json` has a `dotnetDomains` block (`init` writes it), or
`@cpdevtools/dotnet-schematics` is a root devDependency. Run it at the workspace root:
`pnpm exec dotnet-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`.
A repository may wrap it in its own command with more schematics and its own defaults; then use
that command, and `<command> --help` lists what it has. In a workspace without the structure, don't
introduce it unless asked.

## The model

- **Projects live in `projects/<Project>/src/<Project>.csproj`.** The root library is the root
  namespace (`Acme.Orders`), a named library is under it (`Acme.Orders.Integrations`), the service
  is `<Root>.Api`, the tests `<Root>.Tests`.
- **A domain is a folder of a library, and a layer a folder of the domain**:
  `src/<Domain>/<Layer>/`, namespace `<Project>.<Domain>.<Layer>`. Dotted domain names nest.
- **The layers are named, never assumed.** `domain` needs `--layers`. A schematic that needs a
  layer the domain lacks asks first, and where it cannot ask (no terminal, which is how an agent
  runs it) it stops and names the `layer` command. Run that first.
- **A domain has only the layers it uses.** Name the ones the work needs (a record needs `Model`),
  not all five; `layer` adds another when code for it arrives.
- **Each layer may use itself and:**

  | Layer   | May use                   |
  | ------- | ------------------------- |
  | Model   | nothing                   |
  | Data    | Model                     |
  | Feature | Data, Model               |
  | Api     | Feature, Model            |
  | Provide | Api, Feature, Data, Model |

  The service project is not a layer: it may use Feature, Model, Api and Provide, and no Data
  layer.

- **NsDepCop reports a broken boundary as the warning `NSDEPCOP01`, and warnings never fail the
  build.** A green build is not proof: read its output.
- **Injectio writes `Add<Project>()`** from the `[RegisterScoped]`, `[RegisterTransient]` and
  `[RegisterSingleton]` attributes. Nothing is registered by hand.
- **Package versions are central**, in `Directory.Packages.props`. A project file lists a package
  without a version.

## Schematics

| To add                             | Run                                                               |
| ---------------------------------- | ----------------------------------------------------------------- |
| the workspace files and the config | `init [<RootNamespace>]`                                          |
| a library project                  | `library [<Name>] [--packable false] [--description …]`           |
| a domain                           | `domain <Name> --layers <Layer,…> [--project <Library>]`          |
| a layer in a domain                | `layer <Domain> <Layer>`                                          |
| a record                           | `model <Domain> <Name>`                                           |
| a service class                    | `service-class <Domain> <Name> [--lifetime transient\|singleton]` |
| endpoints                          | `endpoint <Domain> <Name> [--route …] [--request]`                |
| the service project                | `service`                                                         |
| the tests project                  | `tests`                                                           |

`--dry-run` lists the changes without writing them; `--help` after a schematic prints its arguments
and options. Every file each one writes: [dotnet.md](../../references/dotnet.md).

## Order for a new service

1. `init <RootNamespace>`, then `library` for the root library.
2. `domain` for each domain, with the layers it starts with.
3. `model`, `service-class`, `endpoint` as the code needs them.
4. `service`, once the root library exists, so it references it and calls its `Add<Root>()`.
5. `tests` last: it references the projects that exist when it runs, and a project created later
   is not added to it.

`model`, `service-class` and `endpoint` write files only. Map new endpoints
(`endpoints.Map<Name>Endpoints()`) where the service starts.

## Mistakes to avoid

- Passing all five layers to `domain` to be safe. Empty layers are noise; add a layer when it is
  needed.
- Creating a project, a domain folder or a layer folder by hand, or with `dotnet new`. The
  schematics also write the project's `package.json`, its `config.nsdepcop` and the central package
  versions.
- A `Version` on a `PackageReference`.
- Registering a service in `Program.cs`. Put the attribute on the class.
- Using a Data layer from the service project, or from an Api layer. Go through Feature.
- Reading a build without `NSDEPCOP01` warnings as checked when the output was not read, or
  silencing the warning.
- Adding endpoints and not mapping them.
- Running `tests` before the projects it should cover.
- Naming a domain with a layer name in it, or a project that is not PascalCase. Both are refused.

## Check it

```bash
pnpm build 2>&1 | grep NSDEPCOP01    # no lines: no boundary is broken
pnpm test
```

Those are the root scripts `git-flow-schematics init` writes. Without them, `dotnet build` and
`dotnet test --project` on the project's `src/` folder do the same for one project.
