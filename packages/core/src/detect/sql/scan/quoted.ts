export interface Scan {
  end: number;
  closed: boolean;
}

/**
 * Scans a quoted run that opens at `from` with the character `quote`. A
 * doubled quote stays inside; so does a backslash-escaped one when
 * `backslash` is set.
 */
export function scanQuoted(sql: string, from: number, quote: string, backslash: boolean): Scan {
  let i = from + 1;
  while (i < sql.length) {
    const c = sql[i];
    if (backslash && c === '\\') i += 2;
    else if (c !== quote) i++;
    else if (sql[i + 1] === quote) i += 2;
    else return { end: i + 1, closed: true };
  }
  return { end: sql.length, closed: false };
}

/** Scans a run that ends at the first `close`, with no escape at all. */
export function scanUntil(sql: string, from: number, close: string): Scan {
  const at = sql.indexOf(close, from);
  return at < 0 ? { end: sql.length, closed: false } : { end: at + close.length, closed: true };
}
