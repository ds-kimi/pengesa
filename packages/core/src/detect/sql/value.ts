import { structureChange } from './structure/occurrence.ts';
import type { Token } from './token.ts';

/** Occurrences of one text always looked at in a query. */
const OWN_OCCURRENCES = 32;
/**
 * Occurrences looked at beyond those, for all texts of one query together. A
 * client can send a value many times to fill the places where it is harmless
 * (`IN ('v', 'v', ...)`) before the one where it is not; the total is bounded
 * because thousands of texts can each occur everywhere in a long query.
 */
const SHARED_OCCURRENCES = 50_000;

/** What is left of the occurrences the texts of one query share. */
export interface Budget {
  left: number;
}

export function newBudget(): Budget {
  return { left: SHARED_OCCURRENCES };
}

interface Occurrence {
  start: number;
  end: number;
  /** Why this occurrence changes the structure; undefined when it is inert. */
  reason: string | undefined;
}

/** Bounds of an occurrence without its leading and trailing whitespace. */
function trimmed(sql: string, from: number, length: number): [number, number] {
  let start = from;
  let end = from + length;
  while (start < end && /\s/.test(sql[start] as string)) start++;
  while (end > start && /\s/.test(sql[end - 1] as string)) end--;
  return [start, end];
}

function occurrences(
  sql: string,
  tokens: readonly Token[],
  text: string,
  budget: Budget,
): Occurrence[] {
  const found: Occurrence[] = [];
  let from = sql.indexOf(text);
  while (from >= 0 && (found.length < OWN_OCCURRENCES || budget.left-- > 0)) {
    const [start, end] = trimmed(sql, from, text.length);
    found.push({ start, end, reason: structureChange(sql, tokens, start, end) });
    from = sql.indexOf(text, from + 1);
  }
  return found;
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
 */
export function checkValue(
  sql: string,
  tokens: readonly Token[],
  forms: readonly string[],
  budget: Budget = newBudget(),
): string | undefined {
  const found = forms.flatMap((form) => occurrences(sql, tokens, form, budget));
  const lenient = tokens.every((token) => token.closed);
  const accident = overlaps(lenient ? found.filter((o) => o.reason === undefined) : []);
  return found.find((o) => o.reason !== undefined && !accident(o))?.reason;
}
