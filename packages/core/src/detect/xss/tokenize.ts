import { tagAt } from './tag.ts';
import type { HtmlToken } from './token.ts';

/** Elements whose content is not parsed as markup until their own end tag. */
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes']);

function push(tokens: HtmlToken[], kind: HtmlToken['kind'], start: number, end: number): number {
  if (end > start) tokens.push({ kind, start, end });
  return end;
}

const END_TAGS = new Map<string, RegExp>();

/**
 * Where the content of the raw element `name` ends: at its end tag. The
 * search starts at `from` in place; cutting the document for each element
 * would copy it once per `<title>`.
 */
function rawEnd(html: string, from: number, name: string): number {
  let endTag = END_TAGS.get(name);
  if (!endTag) {
    endTag = new RegExp(`</${name}(?=[\\s/>])`, 'gi');
    END_TAGS.set(name, endTag);
  }
  endTag.lastIndex = from;
  return endTag.exec(html)?.index ?? html.length;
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

// A `<` opens markup only before a letter, `/` and a letter, `!` or `?`.
// Anywhere else it is text, and `a < b` stays one piece of it.
const MARKUP_START = /<(?:\/?[A-Za-z]|[!?])/g;

/** End of the text that starts at `from`, which is not markup itself. */
function textEnd(html: string, from: number): number {
  MARKUP_START.lastIndex = from + 1;
  return MARKUP_START.exec(html)?.index ?? html.length;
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
    i = push(tokens, 'text', i, textEnd(html, i));
  }
  return tokens;
}
