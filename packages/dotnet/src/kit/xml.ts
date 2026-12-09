import { SchematicsException, type Tree } from '@angular-devkit/schematics';
import { cliName } from './cli-name';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Adds `<PackageVersion Include="<name>" Version="<version>" />` to `Directory.Packages.props`
 * unless the package is there already (any version: the workspace's choice stands). It goes into
 * the first unlabelled `<ItemGroup>` holding package versions, or a new one. Returns whether it
 * added the line.
 */
export function ensurePackageVersion(
  tree: Tree,
  name: string,
  version: string,
  path = 'Directory.Packages.props',
): boolean {
  if (!tree.exists(path)) {
    throw new SchematicsException(`${path} does not exist. Run \`${cliName()} init\` first.`);
  }
  const text = tree.readText(path);
  if (new RegExp(`<PackageVersion\\s+Include="${escapeRegex(name)}"`, 'i').test(text)) return false;

  const line = `<PackageVersion Include="${name}" Version="${version}" />`;
  const group = /([ \t]*)<ItemGroup>\s*?\n((?:[ \t]*<PackageVersion[^\n]*\n)+)([ \t]*)<\/ItemGroup>/.exec(
    text,
  );
  let updated: string;
  if (group) {
    const indent = /^[ \t]*/.exec(group[2])?.[0] ?? '    ';
    const end = group.index + group[0].length - group[3].length - '</ItemGroup>'.length;
    updated = text.slice(0, end) + `${indent}${line}\n` + text.slice(end);
  } else {
    const close = text.lastIndexOf('</Project>');
    if (close < 0) throw new SchematicsException(`${path} has no </Project>.`);
    updated =
      text.slice(0, close).replace(/\s*$/, '\n') +
      `\n  <ItemGroup>\n    ${line}\n  </ItemGroup>\n` +
      text.slice(close);
  }
  tree.overwrite(path, updated);
  return true;
}
