import type { Source } from '../../map/read/lex/tokens.ts';

/** Words that expect a value after them, so that a `/` there starts a regular expression. */
const EXPECTS = new Set(['return', 'typeof', 'case', 'in', 'instanceof', 'void', 'throw', 'else']);
const OPENS = new Set(['(', ',', '=', ':', '[', '?', '{', ';', '=>', '&', '|', '${']);
const TAKES_BODY = new Set(['if', 'while', 'for', 'with']);

/** True when a regular expression can only be meant at `i`. */
function startsValue(source: Source, i: number): boolean {
  const { toks } = source;
  const before = toks[i - 1];
  if (!before) return true;
  if (before.k === 'w') return EXPECTS.has(before.v) && !/^\??\.$/.test(toks[i - 2]?.v ?? '');
  // `!/x/.test(y)`, and not the `!` of TypeScript in `a! / b`.
  if (before.v === '!') return startsValue(source, i - 1);
  return before.k === 'p' && OPENS.has(before.v);
}

/** True when a `/` at `i` can only be meant as a division. */
function endsValue({ toks, match }: Source, i: number): boolean {
  const before = toks[i - 1];
  if (before?.k === 'n') return true;
  if (before?.v === ')') return !TAKES_BODY.has(toks[(match[i - 1] as number) - 1]?.v ?? '');
  if (before?.k === 'w') return !/^(default|extends|await|yield|of|do|new|delete)$/.test(before.v);
  return before?.v === ']';
}

/**
 * The first `/` that could be read two ways, as a line number. A division
 * taken for a regular expression would hide the code after it from this
 * check, so such a file is refused instead of guessed at.
 */
export function unclearSlash(source: Source): number | undefined {
  return source.toks.find(({ k, v }, i) => {
    if (k === 'r') return !startsValue(source, i);
    return k === 'p' && v === '/' && !endsValue(source, i);
  })?.line;
}
