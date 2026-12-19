import type { Token } from '../token.ts';

/**
 * True when an escape pair inside a string or quoted name (a doubled quote,
 * or a backslash and the character after it) has one character inside
 * `[start, end)` and the other outside. The value then swallowed a
 * delimiter the developer wrote, or was cut by one: `'abc\'` in an E string,
 * or `'abc''` where the second quote was meant to close.
 *
 * A backslash at the end of the value that pairs with an ordinary character
 * the developer wrote moves no delimiter: in MySQL `LIKE '%${value}%'` the
 * value `x\` makes `\%`, and the string ends where it always did.
 */
function splitsEscapePair(sql: string, token: Token, start: number, end: number): boolean {
  const quote = sql[token.innerStart - 1];
  if (quote !== "'" && quote !== '"' && quote !== '`') return false;
  let i = token.innerStart;
  while (i < end && i < token.innerEnd) {
    const slashed = token.backslash && sql[i] === '\\';
    const escaped = slashed || (sql[i] === quote && sql[i + 1] === quote);
    const next = i + (escaped ? 2 : 1);
    if (i < start && next > start) return true;
    const swallowed = sql[i + 1];
    if (next > end && (!slashed || swallowed === quote || swallowed === '\\')) return true;
    i = next;
  }
  return false;
}

/**
 * True when the value, placed in a block comment, moves the end of that
 * comment. Postgres comments nest, so a value may hold whole `/* ... *\/`
 * pairs and leave the depth where it was. It may not open one it does not
 * close, close one it did not open, or form an opener or closer together
 * with the character next to it. Where comments do not nest, the first
 * closer already ended the token, so a value still inside it changed nothing.
 */
function nestsComment(sql: string, token: Token, start: number, end: number): boolean {
  if (!token.nests) return false;
  let depth = 0;
  let i = token.innerStart;
  while (i < end && i < token.innerEnd) {
    const two = sql.slice(i, i + 2);
    if (two !== '/*' && two !== '*/') {
      i++;
      continue;
    }
    const inside = i >= start && i + 2 <= end;
    if (!inside && i + 2 > start) return true;
    if (inside) depth += two === '/*' ? 1 : -1;
    if (depth < 0) return true;
    i += 2;
  }
  return depth !== 0;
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
    return nestsComment(sql, token, start, end)
      ? 'value opens or closes an SQL comment'
      : undefined;
  }
  return splitsEscapePair(sql, token, start, end)
    ? 'value escapes the closing quote of an SQL string'
    : undefined;
}
