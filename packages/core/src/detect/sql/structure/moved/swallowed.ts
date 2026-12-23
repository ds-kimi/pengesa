import type { Candidate } from '../../../candidates.ts';
import type { Token } from '../../token.ts';
import { endsInQuote, holdsPair } from './quotes.ts';

/** What stands before a string that a condition or an assignment expects. */
const EXPECTS_STRING = /(?:[=<>~]|\b(?:like|regexp|rlike|glob|match|in\s?\())$/i;
/** Comparisons of a value with a place in the query: a client chooses how many there are of both. */
const MAX_COMPARED = 1_000_000;

/**
 * True for code that stood between two strings: it starts like the rest of a
 * clause and ends where a string is expected. A list (`', '`) is left out,
 * because the application may write that between two values of one string.
 */
function isClause(sql: string, from: number, to: number): boolean {
  return (
    /[\s)]/.test(sql[from] ?? '') && EXPECTS_STRING.test(sql.slice(from, to).trimEnd().slice(-12))
  );
}

/** Offsets of the doubled quotes inside a string. */
function pairsOf(sql: string, token: Token): number[] {
  const quote = sql[token.innerStart - 1] ?? '';
  const inner = sql.slice(token.innerStart, token.innerEnd);
  const pairs: number[] = [];
  let at = inner.indexOf(quote + quote);
  while (at >= 0) {
    pairs.push(token.innerStart + at);
    at = inner.indexOf(quote + quote, at + 2);
  }
  return pairs;
}

/**
 * The value whose last quote paired with the one that was to close its
 * string, when a later value starts with a quote that paired with the one
 * that was to open its own. All between them is then text: with `x'` and
 * `'7`, `SET body='x'' WHERE id=''7'` has no `WHERE` and writes every row.
 * Each value reads as correctly escaped and every string is closed, so
 * neither is reported for itself.
 */
export function swallowedClause(
  sql: string,
  tokens: readonly Token[],
  candidates: readonly Candidate[],
): Candidate | undefined {
  const last = candidates.filter(endsInQuote);
  const next = candidates.filter(({ text }) => /^['"]/.test(text));
  let left = MAX_COMPARED;
  for (const token of tokens) {
    if (token.kind !== 'string' || !token.closed || !holdsPair(sql, token)) continue;
    // The end of the string counts too: `'x'' WHERE id=' ''` ends at the quote that opened the next.
    const pairs = [...pairsOf(sql, token), token.innerEnd];
    for (let i = 1; i < pairs.length && left > 0; i++) {
      const closer = pairs[i - 1] as number;
      const opener = pairs[i] as number;
      if (!isClause(sql, closer + 2, opener)) continue;
      left -= next.length + last.length;
      const ends = opener === token.innerEnd;
      if (!ends && !next.some(({ text }) => sql.startsWith(text, opener + 1))) continue;
      const first = last.find(({ text }) => sql.endsWith(text, closer + 1));
      if (first) return first;
    }
  }
  return undefined;
}
