// Postgres string forms: '...' with '' as the escaped quote, E'...' with
// backslash escapes, B'...', X'...', N'...', U&'...', "quoted names" with ""
// and dollar quoting ($$...$$, $tag$...$tag$).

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

/**
 * Length of a string prefix at `i` (`E`, `B`, `X`, `N`, `U&`) when a quote
 * follows it directly, else 0.
 */
export function stringPrefix(sql: string, i: number): number {
  const c = sql[i];
  if (c === undefined) return 0;
  if ('eEbBxXnN'.includes(c) && sql[i + 1] === "'") return 1;
  if ((c === 'u' || c === 'U') && sql[i + 1] === '&') {
    const q = sql[i + 2];
    if (q === "'" || q === '"') return 2;
  }
  return 0;
}

const TAG = /\$(?:[A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*)?\$/y;

/** The dollar-quote opener at `i` (`$$` or `$tag$`), or undefined. */
export function dollarTag(sql: string, i: number): string | undefined {
  TAG.lastIndex = i;
  return TAG.exec(sql)?.[0];
}

/** Scans a dollar-quoted string that opens at `from` with `tag`. */
export function scanDollar(sql: string, from: number, tag: string): Scan {
  const close = sql.indexOf(tag, from + tag.length);
  return close < 0 ? { end: sql.length, closed: false } : { end: close + tag.length, closed: true };
}
