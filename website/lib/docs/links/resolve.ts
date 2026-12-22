import { posix } from 'node:path';
import { nameHeadings } from '../../markdown/headings.ts';
import { parseMarkdown } from '../../markdown/parse.ts';
import { type DocPage, docPages } from '../pages.ts';
import { readSource } from '../source.ts';
import { onGitHub } from './released.ts';

const anchors = new Map<string, Set<string>>();

function anchorsOf(target: Pick<DocPage, 'file' | 'section'>): Set<string> {
  const key = `${target.file}#${target.section ?? ''}`;
  const known = anchors.get(key);
  if (known) return known;
  const found = new Set(nameHeadings(parseMarkdown(readSource(target))).map(({ id }) => id));
  anchors.set(key, found);
  return found;
}

/** The page that shows this place of the repository. A section can have a page of its own. */
function pageFor(file: string, anchor: string): DocPage | undefined {
  return docPages.find(
    (page) =>
      page.file === file && (!page.section || (anchor !== '' && anchorsOf(page).has(anchor))),
  );
}

/** Where a link written in `from` goes on the site. Throws when it goes nowhere. */
export function resolveLink(url: string, from: DocPage): string {
  if (/^(?:https?:|mailto:)/.test(url)) return url;
  const [path = '', anchor = ''] = url.split('#');
  const file = path ? posix.normalize(posix.join(posix.dirname(from.file), path)) : from.file;
  const page = path === '' && anchorsOf(from).has(anchor) ? from : pageFor(file, anchor);
  if (anchor && file.endsWith('.md') && !anchorsOf(page ?? { file }).has(anchor)) {
    throw new Error(`${from.file} links to ${url}, and ${file} has no such heading`);
  }
  if (!page) return onGitHub(file) + (anchor && `#${anchor}`);
  if (page === from && !path) return `#${anchor}`;
  return page.path + (anchor && anchor !== page.section ? `#${anchor}` : '');
}
