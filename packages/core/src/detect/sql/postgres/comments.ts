import type { Scan } from './strings.ts';

/** Scans `-- ...` up to, and not including, the end of the line. */
export function scanLineComment(sql: string, from: number): Scan {
  let i = from + 2;
  while (i < sql.length && sql[i] !== '\n' && sql[i] !== '\r') i++;
  return { end: i, closed: true };
}

/** Scans `/* ... *\/`. Postgres block comments nest. */
export function scanBlockComment(sql: string, from: number): Scan {
  let depth = 1;
  let i = from + 2;
  while (i < sql.length) {
    if (sql[i] === '/' && sql[i + 1] === '*') {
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
