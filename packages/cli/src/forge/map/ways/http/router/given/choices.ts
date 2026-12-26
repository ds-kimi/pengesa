import { expressionEnd, type Span } from '../../../../read/expression.ts';
import type { Source } from '../../../../read/lex/tokens.ts';

/** A choice between more is data, not a router. */
const MAX_CHOICES = 8;

/** Where each value starts that the expression at `from` may give: `options.app ?? express()`, `a ? b : c`. */
export function choicesOf(source: Source, from: number): number[] {
  const { toks, match } = source;
  const starts = [from];
  const end = expressionEnd(source, from);
  for (let i = from; i < end && starts.length < MAX_CHOICES; i++) {
    const v = toks[i]?.v ?? '';
    // What a function gives is behind its `return`, and its `:` is a type.
    if (v === '=>' || /^(?:async|function|class)$/.test(v)) return [from];
    if (/^[|?:]$/.test(v) && v !== toks[i + 1]?.v) starts.push(i + 1);
    if ((match[i] as number) > i) i = match[i] as number;
  }
  return starts;
}

/** Where the values start that the function at `span` gives back: its own first, then those of functions in it. */
export function givenBack({ toks, match, parent }: Source, { from, to }: Span): number[] {
  const found: Array<{ at: number; depth: number }> = [];
  let depth = 0;
  for (let i = from; i < to; i++) {
    // `() => new Hono()` gives what follows its arrow.
    const isArrow = toks[i]?.v === '=>' && parent[i] === parent[from] && toks[i + 1]?.v !== '{';
    if (toks[i]?.v === 'return' || isArrow) found.push({ at: i + 1, depth });
    if (toks[i]?.v === '{') depth++;
    else if (toks[i]?.v === '}' && (match[i] as number) >= from) depth--;
  }
  return found.sort((a, b) => a.depth - b.depth).map(({ at }) => at);
}
