/** The tool and package versions `init` writes. */
export const VERSIONS = {
  /** https://www.nuget.org/packages/NsDepCop */
  nsDepCop: '3.3.0',
  /** https://www.nuget.org/packages/Injectio */
  injectio: '6.3.0',
  /** https://www.nuget.org/packages/CSharpier */
  csharpier: '1.4.2',
  /** https://www.nuget.org/packages/xunit.v3 */
  xunitV3: '4.0.4',
} as const;

/**
 * The ASP.NET Core packages (Microsoft.AspNetCore.OpenApi, Microsoft.AspNetCore.Mvc.Testing) by
 * target framework: they ship together, and their major follows the framework's.
 * https://www.nuget.org/packages/Microsoft.AspNetCore.OpenApi
 */
export const ASPNETCORE: Readonly<Record<string, string>> = {
  'net10.0': '10.0.16',
  'net11.0': '11.0.1',
};
