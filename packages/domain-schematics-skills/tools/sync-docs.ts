/**
 * Copy the packages' READMEs into the plugin as the skills' references.
 *
 * Each package's README is the one place it is documented. A plugin is installed from this folder
 * alone, so the pages have to be inside it: this writes the repository's README to
 * `references/overview.md` and each `packages/<name>/README.md` to `references/<name>.md`, with the
 * links between them turned into links between the copies. The skills share that one folder.
 *
 *   node tools/sync-docs.ts           write the references
 *   node tools/sync-docs.ts --check   fail if they differ from the READMEs
 *
 * The output is formatted here, with the repository's prettier settings, so what this writes is
 * what is committed.
 */

import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, posix } from 'node:path';
import * as prettier from 'prettier';

const projectDir = join(import.meta.dirname, '..');
const repoDir = join(projectDir, '..', '..');
const packagesDir = join(repoDir, 'packages');
const referencesDir = join(projectDir, 'references');

/** Where a link to a file that is not a page goes: the file on GitHub. */
const REPO_URL = 'https://github.com/cpdevtools/domain-schematics/blob/main';

/** A README and the reference page it becomes. */
interface Page {
  /** The README, from the repository root: `packages/kit/README.md`. */
  readonly source: string;
  /** The reference file: `kit.md`. */
  readonly name: string;
}

/** The repository's README and every package's but this project's own. */
async function findPages(): Promise<Page[]> {
  const pages: Page[] = [{ source: 'README.md', name: 'overview.md' }];
  for (const folder of (await readdir(packagesDir)).sort()) {
    if (folder === basename(projectDir)) continue;
    const readme = join(packagesDir, folder, 'README.md');
    if (
      await stat(readme).then(
        () => true,
        () => false,
      )
    ) {
      pages.push({ source: `packages/${folder}/README.md`, name: `${folder}.md` });
    }
  }
  return pages;
}

/**
 * A page with its relative links repointed: a link to another README (`../kit`, `packages/kit`,
 * `../kit/README.md`) becomes a link to that page's copy, and a link to any other file in the
 * repository becomes its address on GitHub. Web addresses and links within the page stay.
 */
function relink(markdown: string, page: Page, pages: readonly Page[]): string {
  const byFolder = new Map(pages.map((p) => [posix.dirname(p.source), p.name]));
  const from = posix.dirname(page.source);
  return markdown.replace(/\]\(([^)\s]+)\)/g, (whole, target: string) => {
    if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) return whole;
    const [path, anchor = ''] = target.split(/(?=#)/, 2);
    const resolved = posix.normalize(posix.join(from, path)).replace(/\/$/, '');
    const folder = resolved.endsWith('/README.md')
      ? posix.dirname(resolved)
      : resolved === 'README.md'
        ? '.'
        : resolved;
    const name = byFolder.get(folder);
    return name ? `](${name}${anchor})` : `](${REPO_URL}/${resolved}${anchor})`;
  });
}

async function render(page: Page, pages: readonly Page[]): Promise<string> {
  const source = await readFile(join(repoDir, page.source), 'utf-8');
  const header = `<!-- Copied from ${page.source} by tools/sync-docs.ts. Edit that file, then run the sync. -->\n\n`;
  const options = await prettier.resolveConfig(join(referencesDir, page.name));
  return prettier.format(header + relink(source, page, pages), { ...options, parser: 'markdown' });
}

async function existing(): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const names = await readdir(referencesDir).catch(() => [] as string[]);
  for (const name of names) {
    found.set(name, await readFile(join(referencesDir, name), 'utf-8'));
  }
  return found;
}

const check = process.argv.includes('--check');
const pages = await findPages();

const wanted = new Map<string, string>();
for (const page of pages) {
  wanted.set(page.name, await render(page, pages));
}

const current = await existing();
const stale = [
  ...[...wanted].filter(([name, text]) => current.get(name) !== text).map(([name]) => name),
  ...[...current.keys()].filter((name) => !wanted.has(name)),
];

if (check) {
  if (stale.length > 0) {
    console.error(
      `The skills' references differ from the READMEs:\n` +
        stale.map((name) => `  ${name}`).join('\n') +
        `\nRun: pnpm sync.skills`,
    );
    process.exit(1);
  }
  console.log(`${wanted.size} reference pages match the READMEs.`);
} else {
  await rm(referencesDir, { recursive: true, force: true });
  await mkdir(referencesDir, { recursive: true });
  for (const [name, text] of wanted) {
    await writeFile(join(referencesDir, name), text);
  }
  console.log(`Wrote ${wanted.size} reference pages (${stale.length} changed).`);
}
