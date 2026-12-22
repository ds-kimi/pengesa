import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nameHeadings } from '../markdown/headings.ts';
import { parseMarkdown } from '../markdown/parse.ts';
import { decorate } from '../reference/decorate.ts';
import type { DocPage } from './pages.ts';

// The working folder, not the folder of this file: the build moves the code elsewhere.
export const repository = join(process.cwd(), '..');

/** The headings of one section, moved up so that its title is the title of the page. */
function raise(source: string): string {
  let fenced = false;
  return source
    .split('\n')
    .map((line) => {
      if (line.startsWith('```')) fenced = !fenced;
      return fenced ? line : line.replace(/^#(#+ )/, '$1');
    })
    .join('\n');
}

/** One section of a document. Throws when it is not there. */
export function cutSection(source: string, id: string, file: string): string {
  const tree = parseMarkdown(source);
  const names = nameHeadings(tree);
  const headings = (tree.children ?? []).filter((node) => node.type === 'heading');
  const at = names.findIndex((name) => name.id === id);
  const start = headings[at];
  if (!start) throw new Error(`${file} has no section #${id}`);
  const end = headings.slice(at + 1).find((node) => (node.depth ?? 1) <= (start.depth ?? 1));
  return raise(source.slice(start.position?.start.offset, end?.position?.start.offset));
}

/** The Markdown of one page, as it is in the repository. */
export function readSource(page: Pick<DocPage, 'file' | 'section'>): string {
  const source = decorate(readFileSync(join(repository, page.file), 'utf8'), page.file);
  return page.section ? cutSection(source, page.section, page.file) : source;
}
