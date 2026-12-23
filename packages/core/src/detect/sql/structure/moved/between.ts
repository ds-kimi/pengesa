import type { Candidate } from '../../../candidates.ts';
import type { Token } from '../../token.ts';
import { holdsPair, isLoneQuote } from './quotes.ts';

/** Tokens and characters of the longest run looked at: a few short values, with the text around them. */
const MAX_TOKENS = 8;
const MAX_LENGTH = 64;

/** What the application writes between two strings of a list or of a call. */
const LISTED = /[,()]/;
/** What it writes around a value inside a string: blanks, wildcards, the separators of a date. */
const AROUND = /^[\s%_.:/-]*$/;

/**
 * The runs of code between two strings, and whether a quote seems to have
 * moved there: one of the two holds its own quote doubled, or the last one does not end.
 * A name counts only on the left, because `"name" = 'it''s'` is ordinary.
 */
function runsOf(sql: string, tokens: readonly Token[]): Map<string, boolean> {
  const runs = new Map<string, boolean>();
  const open = tokens.at(-1)?.closed === false;
  let left: Token | undefined;
  let at = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] as Token;
    if (token.kind !== 'string' && token.kind !== 'quoted') continue;
    const near = left && i - at <= MAX_TOKENS && token.start - left.end <= MAX_LENGTH;
    const run = left && near ? sql.slice(left.end, token.start) : '';
    if (left && run.trim() && !LISTED.test(run)) {
      const strings = left.kind === 'string' && token.kind === 'string';
      const moved = strings && (open || holdsPair(sql, token));
      const pair = moved || holdsPair(sql, left);
      if (pair || strings) runs.set(run, pair || runs.get(run) === true);
    }
    left = token;
    at = i;
  }
  return runs;
}

/** The candidates that fit in a run, by their text without the blanks around it. */
function shortValues(candidates: readonly Candidate[]): Map<string, Candidate> {
  const values = new Map<string, Candidate>();
  for (const candidate of candidates) {
    if (candidate.text.length > MAX_LENGTH) continue;
    const value = candidate.text.trim();
    if (value && !values.has(value)) values.set(value, candidate);
  }
  return values;
}

/** The first value `run` holds, when the rest of it is what stands around values in a string. */
function valueIn(run: string, values: ReadonlyMap<string, Candidate>) {
  // Every word has to be a value. Asked first, because it answers for nearly
  // all that an application writes without a look at thousands of values.
  if (!(run.match(/\w+/g) ?? []).every((word) => values.has(word))) return undefined;
  let rest = run;
  let first: Candidate | undefined;
  for (const [value, candidate] of values) {
    if (!run.includes(value)) continue;
    first ??= candidate;
    rest = rest.replaceAll(value, ' ');
  }
  return first && AROUND.test(rest) ? { first, rest } : undefined;
}

/**
 * The value that stands bare between two strings, alone or with what the
 * application wrote around it in a string. Nothing in it is more than one
 * token, so on its own it is let through; what put it there is another
 * value, whose last character is a quote. With `'`, `-` and `'` in
 * `a='${x}' AND b='${y}' AND c='${z}'`, MySQL reads `a = ('...' - '...')`,
 * which is `a = 0` and true for every text.
 *
 * When neither string holds a doubled quote, as in `a LIKE '%${x}%'` with
 * `'`, only a lone quote can have done it: a longer value that closes the
 * string is reported for itself.
 */
export function betweenStrings(
  sql: string,
  tokens: readonly Token[],
  candidates: readonly Candidate[],
): Candidate | undefined {
  const runs = runsOf(sql, tokens);
  // Most queries have none, and a job may send thousands against one long list.
  if (!runs.size) return undefined;
  const lone = candidates.find(isLoneQuote);
  const values = shortValues(candidates);
  for (const [run, pair] of runs) {
    if (!pair && !lone) continue;
    // `LIKE '%'%'`: nobody takes one string modulo another.
    if (lone && /^[\s%]+$/.test(run)) return lone;
    const held = valueIn(run, values);
    if (held && (pair || held.rest.includes('%') || held.first.text === run)) return held.first;
  }
  return undefined;
}
