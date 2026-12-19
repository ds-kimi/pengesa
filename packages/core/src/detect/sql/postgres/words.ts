// Unquoted pieces: names and keywords, numbers, parameters, operators.

const WORD = /[A-Za-z_\u0080-\uffff][A-Za-z0-9_$\u0080-\uffff]*/y;
const NUMBER =
  /(?:0[xX][0-9A-Fa-f_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*)?\.?\d[\d_]*(?:[eE][+-]?\d+)?\.?)/y;
const PARAM = /\$\d+/y;
const SPACE = /[ \t\n\r\f\v]+/y;
const OPERATOR_CHARS = '+-*/<>=~!@#%^&|`?';

function matchAt(pattern: RegExp, sql: string, i: number): number {
  pattern.lastIndex = i;
  const m = pattern.exec(sql);
  return m && m[0].length > 0 ? i + m[0].length : i;
}

/** End of the whitespace run at `i`; `i` itself when there is none. */
export function scanSpace(sql: string, i: number): number {
  return matchAt(SPACE, sql, i);
}

/** End of the name or keyword at `i`; `i` itself when there is none. */
export function scanWord(sql: string, i: number): number {
  return matchAt(WORD, sql, i);
}

/** End of the number or `$1` parameter at `i`, with which one it is. */
export function scanNumber(sql: string, i: number): { end: number; param: boolean } {
  const param = matchAt(PARAM, sql, i);
  if (param > i) return { end: param, param: true };
  return { end: matchAt(NUMBER, sql, i), param: false };
}

/**
 * End of the operator at `i`: a run of operator characters that stops before
 * a comment opener, so `a=--x` and `1*\/**\/2` still yield their comments.
 */
export function scanOperator(sql: string, i: number): number {
  let end = i;
  while (end < sql.length && OPERATOR_CHARS.includes(sql[end] as string)) {
    const two = sql.slice(end, end + 2);
    if (two === '--' || two === '/*') break;
    end++;
  }
  return end;
}
