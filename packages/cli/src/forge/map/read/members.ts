import { bodyAfter, expressionEnd, type Span } from './expression.ts';
import type { Source } from './lex/tokens.ts';

const MODIFIERS = new Set(
  'async static public private protected readonly override abstract get set declare accessor * #'.split(
    ' ',
  ),
);

/** Steps over `<T extends …>` when it leads to what `accepts` a token; else returns `i`. */
export function afterTypeArguments(source: Source, i: number, ends: readonly string[]): number {
  const { toks, match } = source;
  if (toks[i]?.v !== '<') return i;
  let depth = 0;
  for (let j = i; j < toks.length && j < i + 200; j++) {
    const v = toks[j]?.v;
    if (v === '<') depth++;
    else if (v === '>' && --depth === 0) return ends.includes(toks[j + 1]?.v ?? '') ? j + 1 : i;
    else if (v === ';' || v === ')') return i;
    else if ((match[j] as number) > j) j = match[j] as number;
  }
  return i;
}

/** The end of the member whose name is at `name`, and whether it is a real one. */
function memberEnd(source: Source, name: number, close: number): number {
  const { toks } = source;
  const next = afterTypeArguments(source, name + 1, ['(']);
  if (toks[next]?.v === '(') return bodyAfter(source, next)?.to ?? expressionEnd(source, next);
  return Math.min(close - 1, expressionEnd(source, name));
}

/**
 * The named parts of a class body or an object literal that opens at
 * `open`: methods, fields, and `{ name }` written short. A member is where
 * a call `users.find()` leads, so that the other methods of `users` do not
 * count as reached.
 */
export function membersOf(source: Source, open: number): Map<string, Span> {
  const { toks, match } = source;
  const close = match[open] as number;
  const members = new Map<string, Span>();
  let i = open + 1;
  while (i < close) {
    const start = i;
    while (
      MODIFIERS.has(toks[i]?.v ?? '') &&
      !['(', ':', ',', '=', '}'].includes(toks[i + 1]?.v ?? '')
    )
      i++;
    const tok = toks[i];
    if (tok && (tok.k === 'w' || tok.k === 's')) {
      const to = memberEnd(source, i, close);
      members.set(tok.v, { from: i, to });
      i = to + 1;
    } else if (tok?.v === '{') {
      // `static { … }` ends with its brace, whatever follows on the line.
      i = Math.max(i, match[i] as number) + 1;
    } else {
      i = Math.max(expressionEnd(source, i), match[i] as number) + 1;
    }
    while ([',', ';'].includes(toks[i]?.v ?? '')) i++;
    if (i <= start) i = start + 1;
  }
  return members;
}
