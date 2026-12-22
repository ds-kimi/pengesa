import type { Dialect, Setting } from './types.ts';

export interface WrittenQuery {
  sql: string;
  /** Where the value was written; absent when it is sent as a parameter. */
  value?: { start: number; end: number };
}

const HEAD = 'SELECT name, price FROM products ';
// On the same line as the value: a comment opened by the value then hides a real condition.
const TAIL = ' AND public = true';

export const PLACEHOLDER: Record<Dialect, string> = { postgres: '$1', mysql: '?', sqlite: '?' };

/** Where the second line of the drawing starts. */
export const SECOND_LINE: number = HEAD.length;

/** The query an application would send for this value, written the way `setting` says. */
export function writeQuery(value: string, { way, dialect }: Setting): WrittenQuery {
  if (way === 'parameter') return { sql: `${HEAD}WHERE name = ${PLACEHOLDER[dialect]}${TAIL}` };
  const quote = way === 'number' ? '' : "'";
  const written = way === 'doubled' ? value.replaceAll("'", "''") : value;
  const before = `${HEAD}WHERE ${way === 'number' ? 'price <' : 'name ='} ${quote}`;
  const place = { start: before.length, end: before.length + written.length };
  return { sql: `${before}${written}${quote}${TAIL}`, value: place };
}
