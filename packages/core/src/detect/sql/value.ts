import { type Finder, finderOf } from '../occurrences/finder.ts';
import { type Budget, newBudget, offsetsOf } from '../occurrences/offsets.ts';
import { structureChange, tokenAt } from './structure/occurrence.ts';
import { skipper } from './structure/skip.ts';
import type { Token, TokenKind } from './token.ts';

interface Occurrence {
  start: number;
  end: number;
  /** The text found there: one of the forms of the value. */
  form: string;
  /** Why this occurrence changes the structure; undefined when it is inert. */
  reason: string | undefined;
}

/** Length of the whitespace at the start and at the end of `text`. */
function blanksOf(text: string): [number, number] {
  let start = 0;
  let end = text.length;
  while (start < end && /\s/.test(text[start] as string)) start++;
  while (end > start && /\s/.test(text[end - 1] as string)) end--;
  return [start, text.length - end];
}

/**
 * SQLite reads a query as a C string, and a comment may run to its end: with a
 * NUL in `-- by ${name}`, the `WHERE` on the next line is gone. In a string or
 * a name the end only makes the query fail.
 */
const HOLDS_NUL: ReadonlySet<TokenKind> = new Set(['string', 'quoted']);

function occurrences(
  sql: string,
  tokens: readonly Token[],
  text: string,
  budget: Budget,
  find: Finder,
): Occurrence[] {
  const [before, after] = blanksOf(text);
  const hasNul = text.includes('\0');
  return offsetsOf(sql, text, budget, { find, after: skipper(tokens, text.length) }).map((from) => {
    const start = from + before;
    const end = from + text.length - after;
    const kind = hasNul ? tokens[tokenAt(tokens, start)]?.kind : undefined;
    const cut = kind && !HOLDS_NUL.has(kind) ? 'value ends the SQL query' : undefined;
    return { start, end, form: text, reason: structureChange(sql, tokens, start, end) ?? cut };
  });
}

/**
 * Tells whether an occurrence overlaps one of `inert`. They are sorted once,
 * so a value that occurs thousands of times is not compared with itself
 * pair by pair.
 */
function overlaps(inert: Occurrence[]): (o: Occurrence) => boolean {
  inert.sort((a, b) => a.start - b.start);
  let reach = 0;
  const reaches = inert.map((o) => {
    reach = Math.max(reach, o.end);
    return reach;
  });
  return (o) => {
    let lo = 0;
    let hi = inert.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((inert[mid] as Occurrence).start < o.end) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 && (reaches[lo - 1] as number) > o.start;
  };
}

/**
 * Decides whether a value, in any of the `forms` the query may hold it in,
 * changes the structure of the query. Returns the reason, else undefined.
 *
 * The application wrote the value at one place, and the text of the value
 * can also turn up beside it by accident: `it's`, written as `it''s`, holds
 * `'s` right after a quote. Two places the application wrote cannot overlap,
 * so an occurrence that overlaps an inert one is that accident and is left
 * alone. This only holds for a query in which every string and comment is
 * closed. A value that really swallowed a delimiter shifts every quote after
 * it and leaves the last string open, and then every occurrence counts.
 *
 * The accident is one form of the value inside another. A value that overlaps
 * itself, in the same form, was made to: it holds what the application writes
 * after it, and the second copy is the one that looks harmless. Only a run of
 * quotes, backslashes or `$` overlaps itself wherever it stands.
 *
 * Nor does a comment excuse anything. A value sent to two places of a query
 * can hold what stands between them, and then overlaps its own copy in the
 * comment that it opened.
 */
export function checkValue(
  sql: string,
  tokens: readonly Token[],
  forms: readonly string[],
  budget: Budget = newBudget(),
  find: Finder = finderOf(sql),
): string | undefined {
  const found = forms.flatMap((form) => occurrences(sql, tokens, form, budget, find));
  if (found.every((o) => o.reason === undefined)) return undefined;
  const lenient = tokens.every((token) => token.closed);
  const excuses = (o: Occurrence) =>
    o.reason === undefined && tokens[tokenAt(tokens, o.start)]?.kind !== 'comment';
  const inert = lenient ? found.filter(excuses) : [];
  for (const form of forms) {
    const isRun = /^['"`\\$]+$/.test(form);
    const accident = overlaps(inert.filter((o) => isRun || o.form !== form));
    const own = found.find((o) => o.form === form && o.reason !== undefined && !accident(o));
    if (own) return own.reason;
  }
  return undefined;
}
