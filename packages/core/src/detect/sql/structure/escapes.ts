import type { Token } from '../token.ts';

const PAIR = 1;
const CLOSER = 2;

// Pairs are read from the start of a token, and a client chooses how long
// the token is and how often its values occur there. So each token is read
// once, and an occurrence only looks at its own two ends.
const read = new WeakMap<Token, Uint8Array>();

/** What starts at each character inside `token`: 0, `PAIR` or `CLOSER`. */
function marksOf(token: Token, at: (i: number) => number): Uint8Array {
  let marks = read.get(token);
  if (!marks) {
    marks = new Uint8Array(token.innerEnd - token.innerStart);
    for (let i = token.innerStart; i < token.innerEnd; ) {
      const mark = at(i);
      marks[i - token.innerStart] = mark;
      i += mark ? 2 : 1;
    }
    read.set(token, marks);
  }
  return marks;
}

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
  const slashed = (i: number) => token.backslash && sql[i] === '\\';
  const marks = marksOf(token, (i) =>
    slashed(i) || (sql[i] === quote && sql[i + 1] === quote) ? PAIR : 0,
  );
  if (marks[start - 1 - token.innerStart]) return true;
  if (!marks[end - 1 - token.innerStart]) return false;
  return !slashed(end - 1) || sql[end] === quote || sql[end] === '\\';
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
  const marks = marksOf(token, (i) => {
    const two = sql.slice(i, i + 2);
    return two === '/*' ? PAIR : two === '*/' ? CLOSER : 0;
  });
  const [from, to] = [start - token.innerStart, end - token.innerStart];
  if (marks[from - 1] || marks[to - 1]) return true;
  let depth = 0;
  for (let i = from; i < to; i++) {
    if (marks[i]) depth += marks[i] === PAIR ? 1 : -1;
    if (depth < 0) return true;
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
