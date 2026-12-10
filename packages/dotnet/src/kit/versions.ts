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
  /**
   * Microsoft.AspNetCore.OpenApi and Microsoft.AspNetCore.Mvc.Testing: they ship together, and
   * their major follows the framework's (net11.0).
   * https://www.nuget.org/packages/Microsoft.AspNetCore.OpenApi
   */
  aspNetCore: '11.0.1',
} as const;
