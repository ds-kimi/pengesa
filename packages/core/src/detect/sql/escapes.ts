import type { Token } from './token.ts';

/**
 * True when an escape pair inside a string or quoted name (a doubled quote,
 * or a backslash and the character after it) has one character inside
 * `[start, end)` and the other outside. The value then swallowed a
 * delimiter the developer wrote, or was cut by one: `'abc\'` in an E string,
 * or `'abc''` where the second quote was meant to close.
 */
function splitsEscapePair(sql: string, token: Token, start: number, end: number): boolean {
  const quote = sql[token.innerStart - 1];
  if (quote !== "'" && quote !== '"') return false;
  let i = token.innerStart;
  while (i < end && i < token.innerEnd) {
    const escaped =
      (token.backslash && sql[i] === '\\') || (sql[i] === quote && sql[i + 1] === quote);
    const next = i + (escaped ? 2 : 1);
    if ((i < start && next > start) || next > end) return true;
    i = next;
  }
  return false;
}

/** True when the value, placed in a block comment, opens a nested one. */
function nestsComment(sql: string, token: Token, start: number, end: number): boolean {
  if (sql[token.start] !== '/') return false;
  return sql.slice(Math.max(start - 1, token.innerStart), end + 1).includes('/*');
}

/**
 * Why a value that sits between the delimiters of a string, quoted name or
 * comment still changes where that token ends; undefined when it does not.
 */
export function breaksOut(
  sql: string,
  token: Token,
  start: number,
  end: number,
): string | undefined {
  if (token.kind === 'comment') {
    return nestsComment(sql, token, start, end) ? 'value opens a nested SQL comment' : undefined;
  }
  return splitsEscapePair(sql, token, start, end)
    ? 'value escapes the closing quote of an SQL string'
    : undefined;
}
