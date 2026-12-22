import type { HtmlToken } from './token.ts';

// Reading one tag. The rules are the tokenizer states of the HTML standard,
// reduced to where attribute values start and end.
// https://html.spec.whatwg.org/multipage/parsing.html#tag-open-state

const TAG_NAME = /<\/?([A-Za-z][^\s/>]*)/y;
const ATTRIBUTE = /[\s/]*([^\s/>=][^\s/>=]*)?(\s*=\s*)?/y;

export interface Tag {
  /** Lowercase tag name. */
  name: string;
  closing: boolean;
  end: number;
}

/** End of the attribute value that starts at `i`, and where its content is. */
function valueAt(html: string, i: number): { from: number; to: number; end: number } {
  const quote = html[i];
  if (quote === '"' || quote === "'") {
    const close = html.indexOf(quote, i + 1);
    const to = close < 0 ? html.length : close;
    return { from: i + 1, to, end: Math.min(to + 1, html.length) };
  }
  let to = i;
  while (to < html.length && !/[\s>]/.test(html[to] as string)) to++;
  return { from: i, to, end: to };
}

/**
 * Reads the attributes from `i` to the end of the tag, adding a `value`
 * token for each value and `markup` tokens for everything between. Returns
 * the offset after the closing `>`.
 */
function attributesAt(html: string, i: number, tokens: HtmlToken[]): number {
  let at = i;
  let markupFrom = i;
  while (at < html.length && html[at] !== '>') {
    ATTRIBUTE.lastIndex = at;
    const m = ATTRIBUTE.exec(html) as RegExpExecArray;
    at += m[0].length;
    if (!m[2]) {
      // Nothing was read: a stray `=`. Step over it so the loop moves on.
      if (!m[0]) at++;
      continue;
    }
    const value = valueAt(html, at);
    tokens.push({ kind: 'markup', start: markupFrom, end: value.from });
    const attribute = (m[1] ?? '').toLowerCase();
    if (value.to > value.from)
      tokens.push({ kind: 'value', start: value.from, end: value.to, attribute });
    markupFrom = value.to;
    at = value.end;
  }
  const end = Math.min(at + 1, html.length);
  tokens.push({ kind: 'markup', start: markupFrom, end });
  return end;
}

/** Reads the tag that opens at `i` into `tokens`; undefined when `<` is text there. */
export function tagAt(html: string, i: number, tokens: HtmlToken[]): Tag | undefined {
  TAG_NAME.lastIndex = i;
  const m = TAG_NAME.exec(html);
  if (!m) return undefined;
  const nameEnd = i + m[0].length;
  tokens.push({ kind: 'markup', start: i, end: nameEnd });
  const end = attributesAt(html, nameEnd, tokens);
  return { name: (m[1] as string).toLowerCase(), closing: html[i + 1] === '/', end };
}

// `<!-->` and `<!--->` are whole comments, and `--!>` ends one too.
// https://html.spec.whatwg.org/multipage/parsing.html#comment-start-state
const COMMENT_END = /--!?>/g;

/** Reads the comment at `i`: its marks are markup, so a value that holds one is seen. */
export function commentAt(html: string, i: number, tokens: HtmlToken[]): number {
  const empty = /^-?>/.exec(html.slice(i + 4, i + 6))?.[0].length ?? 0;
  const from = Math.min(i + 4 + empty, html.length);
  tokens.push({ kind: 'markup', start: i, end: from });
  if (empty) return from;
  COMMENT_END.lastIndex = from;
  const close = COMMENT_END.exec(html);
  const to = close?.index ?? html.length;
  if (to > from) tokens.push({ kind: 'comment', start: from, end: to });
  if (close) tokens.push({ kind: 'markup', start: to, end: COMMENT_END.lastIndex });
  return close ? COMMENT_END.lastIndex : to;
}
