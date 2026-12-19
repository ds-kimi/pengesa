import { structureChange } from './structure/occurrence.ts';
import type { Token } from './token.ts';

/** Occurrences of one text looked at per query; more are not examined. */
const MAX_OCCURRENCES = 32;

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

function occurrences(sql: string, tokens: readonly Token[], text: string): Occurrence[] {
  const found: Occurrence[] = [];
  let from = sql.indexOf(text);
  for (let n = 0; from >= 0 && n < MAX_OCCURRENCES; n++) {
    const [start, end] = trimmed(sql, from, text.length);
    found.push({ start, end, reason: structureChange(sql, tokens, start, end) });
    from = sql.indexOf(text, from + 1);
  }
  return found;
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
): string | undefined {
  const found = forms.flatMap((form) => occurrences(sql, tokens, form));
  const lenient = tokens.every((token) => token.closed);
  const inert = lenient ? found.filter((o) => o.reason === undefined) : [];
  for (const o of found) {
    if (o.reason === undefined) continue;
    if (!inert.some((other) => other.start < o.end && o.start < other.end)) return o.reason;
  }
  return undefined;
}
