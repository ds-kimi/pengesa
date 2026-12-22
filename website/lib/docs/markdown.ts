import { parseMarkdown } from '../markdown/parse.ts';
import { type Node, walk } from '../markdown/tree.ts';
import { site } from '../site.ts';
import { resolveImage } from './links/media.ts';
import { resolveLink } from './links/resolve.ts';
import type { DocPage } from './pages.ts';
import { readSource } from './source.ts';

interface Change {
  at: number;
  from: string;
  to: string;
}

function full(address: string): string {
  if (!address.startsWith('/')) return address;
  const [path = '', anchor] = address.split('#');
  const file = path.startsWith('/media/') ? path : `${path}.md`;
  return site.url + file + (anchor ? `#${anchor}` : '');
}

function changeOf(node: Node, source: string, page: DocPage): Change[] {
  if (!['link', 'image', 'definition'].includes(node.type) || !node.url) return [];
  const end = node.position?.end.offset ?? 0;
  const at = source.lastIndexOf(node.url, end);
  if (at < (node.position?.start.offset ?? 0)) return [];
  const address =
    node.type === 'image'
      ? resolveImage(node.url, node.alt ?? '', page.file)
      : resolveLink(node.url, page);
  return [{ at, from: node.url, to: full(address) }];
}

/** The page for a program or an agent: the source, with links that work from anywhere. */
export function pageMarkdown(page: DocPage): string {
  const source = readSource(page);
  const changes = [...walk(parseMarkdown(source))].flatMap((node) => changeOf(node, source, page));
  let text = source;
  for (const { at, from, to } of changes.toSorted((a, b) => b.at - a.at)) {
    text = text.slice(0, at) + to + text.slice(at + from.length);
  }
  return `${text.trimEnd()}\n`;
}
