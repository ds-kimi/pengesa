// The pieces of JavaScript syntax that take more than one character.
// https://tc39.es/ecma262/#sec-ecmascript-language-lexical-grammar

export const SPACE: RegExp = /[\s\ufeff]+/y;
export const WORD: RegExp = /(?:[A-Za-z_$]|(?!\s)[\u0080-\uffff])(?:[\w$]|(?!\s)[\u0080-\uffff])*/y;
export const NUMBER: RegExp =
  /(?:0[xXoObB][\da-fA-F_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y;

/** Length of the match of the sticky `pattern` at `i`, 0 when there is none. */
export function stickyLength(pattern: RegExp, code: string, i: number): number {
  pattern.lastIndex = i;
  return pattern.exec(code)?.[0].length ?? 0;
}

// U+2028 and U+2029 end a line comment, but are allowed inside a string.
const LINE_END = /[\n\r\u2028\u2029]/g;

/** Offset of the next line terminator from `i`, or the end of the code. */
export function lineEnd(code: string, i: number): number {
  LINE_END.lastIndex = i;
  return LINE_END.exec(code)?.index ?? code.length;
}

/**
 * Offset of the quote that closes the string opened at `i`. A string that
 * is not closed stops at the line end, where JavaScript ends it with an
 * error, or at the end of the code.
 */
export function quotedEnd(code: string, i: number, quote: string): number {
  let j = i + 1;
  while (j < code.length) {
    const c = code[j];
    if (c === quote || c === '\n' || c === '\r') return j;
    j += c === '\\' ? 2 : 1;
  }
  return code.length;
}

/** Offset of the `/` that closes the regular expression opened at `i`. */
export function regexEnd(code: string, i: number): number {
  let inClass = false;
  let j = i + 1;
  while (j < code.length) {
    const c = code[j];
    if (c === '\n' || c === '\r' || (c === '/' && !inClass)) return j;
    if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    j += c === '\\' ? 2 : 1;
  }
  return code.length;
}

/** End of the plain text of a template literal from `i`: its backtick or `${`. */
export function templateTextEnd(code: string, i: number): number {
  let j = i;
  while (j < code.length) {
    const c = code[j];
    if (c === '`' || (c === '$' && code[j + 1] === '{')) return j;
    j += c === '\\' ? 2 : 1;
  }
  return code.length;
}
