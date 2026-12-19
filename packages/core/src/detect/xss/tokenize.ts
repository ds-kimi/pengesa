import { tagAt } from './tag.ts';
import type { HtmlToken } from './token.ts';

/** Elements whose content is not parsed as markup until their own end tag. */
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes']);

function push(tokens: HtmlToken[], kind: HtmlToken['kind'], start: number, end: number): number {
  if (end > start) tokens.push({ kind, start, end });
  return end;
}

/** Where the content of the raw element `name` ends: at its end tag. */
function rawEnd(html: string, from: number, name: string): number {
  const close = new RegExp(`</${name}(?=[\\s/>])`, 'i').exec(html.slice(from));
  return close ? from + close.index : html.length;
}

/** Reads the comment, declaration or tag at `i`; `i` itself when `<` is text. */
function markupAt(html: string, i: number, tokens: HtmlToken[]): number {
  if (html.startsWith('<!--', i)) {
    const close = html.indexOf('-->', i + 4);
    return push(tokens, 'comment', i, close < 0 ? html.length : close + 3);
  }
  if (html[i + 1] === '!' || html[i + 1] === '?') {
    const close = html.indexOf('>', i);
    return push(tokens, 'markup', i, close < 0 ? html.length : close + 1);
  }
  const tag = tagAt(html, i, tokens);
  if (!tag) return i;
  if (tag.closing || !RAW.has(tag.name)) return tag.end;
  return push(tokens, 'raw', tag.end, rawEnd(html, tag.end, tag.name));
}

/**
 * Splits an HTML document or fragment into tokens that cover it end to
 * end. It never throws; a tag or comment that is not closed runs to the end.
 */
export function tokenizeHtml(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  let i = 0;
  while (i < html.length) {
    const next = html[i] === '<' ? markupAt(html, i, tokens) : i;
    if (next > i) {
      i = next;
      continue;
    }
    const lt = html.indexOf('<', i + 1);
    i = push(tokens, 'text', i, lt < 0 ? html.length : lt);
  }
  return tokens;
}
