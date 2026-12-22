import { plain, type Token } from '../token.ts';

// Unquoted pieces: whitespace, names and keywords, numbers, parameters,
// operators and punctuation. The dialects differ in what opens a comment,
// or a quoted name, which is why the operator scan is told.

const WORD = /[A-Za-z_\u0080-\uffff][A-Za-z0-9_$\u0080-\uffff]*/y;
// `1.`, `.5` and `1.e1` are each one number in all three engines.
const NUMBER =
  /(?:0[xX][0-9A-Fa-f_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)/y;
const PARAM = /\$\d+/y;
const SPACE = /[ \t\n\r\f\v]+/y;
const OPERATOR_CHARS = '+-*/<>=~!@#%^&|`?';
const PUNCT = '()[],;:.';

/** True when a run of operator characters stops before `i`: a comment or a quoted name opens there. */
export type OperatorEnd = (sql: string, i: number) => boolean;

function matchAt(pattern: RegExp, sql: string, i: number): number {
  pattern.lastIndex = i;
  const m = pattern.exec(sql);
  return m && m[0].length > 0 ? i + m[0].length : i;
}

/**
 * End of the operator at `i`: a run of operator characters that stops before
 * a comment opener, so `a=--x` and `1*\/**\/2` still yield their comments, and
 * before a backtick that quotes: taken for part of the `=` in a=`b`, it would
 * turn every quote after it around.
 */
function scanOperator(sql: string, i: number, endsOperator: OperatorEnd): number {
  let end = i;
  while (end < sql.length && OPERATOR_CHARS.includes(sql[end] as string)) {
    if (endsOperator(sql, end)) break;
    end++;
  }
  return end;
}

/** The token at `i` when no comment, string or quoted name starts there. */
export function plainAt(sql: string, i: number, endsOperator: OperatorEnd): Token {
  const space = matchAt(SPACE, sql, i);
  if (space > i) return plain('space', i, space);
  const word = matchAt(WORD, sql, i);
  if (word > i) return plain('word', i, word);
  const param = matchAt(PARAM, sql, i);
  if (param > i) return plain('param', i, param);
  const number = matchAt(NUMBER, sql, i);
  if (number > i) return plain('number', i, number);
  const operator = scanOperator(sql, i, endsOperator);
  if (operator > i) return plain('operator', i, operator);
  return plain(PUNCT.includes(sql[i] as string) ? 'punct' : 'unknown', i, i + 1);
}
