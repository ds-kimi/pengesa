import type { Candidate } from '../../../candidates.ts';
import type { Token } from '../../token.ts';
import { endsInQuote, holdsPair } from './quotes.ts';

/** What stands before a string that a condition or an assignment expects. */
const EXPECTS_STRING = /(?:[=<>~]|\|\||\b(?:like|regexp|rlike|glob|match|in\s?\())$/i;
/** The words that make a literal with the string after them: `= date '...'`, `= N'...'`. */
const TYPED =
  /[=<>~]\s*(?:date|time|timestamp(?:tz)?|interval|uuid|jsonb?|binary|[nebx]|_[a-z]\w*)$/i;
/** How the rest of a clause starts after a string: a cast, an operator and the next column included. */
const GOES_ON = /[\s),:|]/;
/** Comparisons of a value with a place in the query: a client chooses how many there are of both. */
const MAX_COMPARED = 1_000_000;

/**
 * True for code that stood between two strings: it starts like the rest of a
 * clause and ends where a string is expected. A list (`', '`) does not,
 * because the application may write that between two values of one string.
 * When the string `ends` there, no quote of a value says that one was to
 * start, and less is taken for a clause: `size=5'', color=` is a text.
 */
function isClause(sql: string, from: number, to: number, ends: boolean): boolean {
  const first = sql[from] ?? '';
  const last = sql.slice(from, to).trimEnd().slice(-24);
  if (ends) return /[\s)]/.test(first) && EXPECTS_STRING.test(last);
  return GOES_ON.test(first) && (EXPECTS_STRING.test(last) || TYPED.test(last));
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
  let left = MAX_COMPARED;
  const enders = candidates.filter(endsInQuote);
  const starters = candidates.filter(({ text }) => /^['"]/.test(text));
  for (const token of tokens) {
    if (token.kind !== 'string' || !token.closed || !holdsPair(sql, token)) continue;
    // The end of the string counts too: `'x'' WHERE id=' ''` ends at the quote that opened the next.
    const pairs = [...pairsOf(sql, token), token.innerEnd];
    for (let i = 1; i < pairs.length && left > 0; i++) {
      const closer = pairs[i - 1] as number;
      const opener = pairs[i] as number;
      const ends = opener === token.innerEnd;
      if (!isClause(sql, closer + 2, opener, ends)) continue;
      left -= enders.length + starters.length;
      const quote = sql[opener];
      if (
        !ends &&
        !starters.some(({ text }) => text[0] === quote && sql.startsWith(text, opener + 1))
      )
        continue;
      const first = enders.find((c) => sql.endsWith(c.text, closer + 1));
      if (first) return first;
    }
  }
  return undefined;
}
