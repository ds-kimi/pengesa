import { type DocPage, docPages } from '../docs/pages.ts';
import { readSource } from '../docs/source.ts';
import { nameHeadings } from '../markdown/headings.ts';
import { parseMarkdown } from '../markdown/parse.ts';
import { textOf } from '../markdown/tree.ts';
import type { Entry } from './types.ts';

function entriesOf(page: DocPage): Entry[] {
  const tree = parseMarkdown(readSource(page));
  const names = nameHeadings(tree);
  const top: Entry = { href: page.path, page: page.label, heading: '', text: page.description };
  const entries = [top];
  for (const node of tree.children ?? []) {
    if (node.type !== 'heading') {
      const entry = entries.at(-1) ?? top;
      entry.text += ` ${spaced(node)}`;
      continue;
    }
    const name = names.shift();
    if (!name || name.depth === 1) continue;
    entries.push({ ...top, href: `${page.path}#${name.id}`, heading: name.text, text: '' });
  }
  return entries.map((entry) => ({ ...entry, text: entry.text.replace(/\s+/g, ' ').trim() }));
}

/** The text of a block, where the cells of a table and the items of a list stay apart. */
function spaced(node: Parameters<typeof textOf>[0]): string {
  const apart = ['table', 'tableRow', 'list', 'listItem', 'blockquote'];
  return apart.includes(node.type) ? (node.children ?? []).map(spaced).join(' ') : textOf(node);
}

export function searchEntries(): Entry[] {
  return docPages.flatMap(entriesOf);
}
