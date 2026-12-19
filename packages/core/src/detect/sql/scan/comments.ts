import type { Scan } from './quoted.ts';

/** Scans a line comment up to, and not including, the end of the line. */
export function scanLineComment(sql: string, from: number, opener: number): Scan {
  let i = from + opener;
  while (i < sql.length && sql[i] !== '\n' && sql[i] !== '\r') i++;
  return { end: i, closed: true };
}

/**
 * Scans `/* ... *\/`. Postgres block comments nest; in MySQL and SQLite the
 * first closer ends the comment whatever it holds.
 */
export function scanBlockComment(sql: string, from: number, nested: boolean): Scan {
  let depth = 1;
  let i = from + 2;
  while (i < sql.length) {
    if (nested && sql[i] === '/' && sql[i + 1] === '*') {
      depth++;
      i += 2;
    } else if (sql[i] === '*' && sql[i + 1] === '/') {
      depth--;
      i += 2;
      if (depth === 0) return { end: i, closed: true };
    } else i++;
  }
  return { end: sql.length, closed: false };
}
