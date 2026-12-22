import { type CodeToken, nestAt, push, type Reader, templateAt } from './reader.ts';
import { lineEnd, NUMBER, quotedEnd, regexEnd, SPACE, stickyLength, WORD } from './scan.ts';

// Words after which a `/` starts a regular expression: they expect an
// expression, where an identifier would end one.
const BEFORE_EXPRESSION = new Set([
  'return',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'throw',
  'case',
  'do',
  'else',
  'yield',
  'await',
]);

/** A string or a regular expression: its delimiters are syntax, its inside text. */
function delimitedAt(reader: Reader, code: string, i: number, close: number): number {
  reader.regexOk = false;
  push(reader, 'syntax', i, i + 1);
  if (close > i + 1) push(reader, 'text', i + 1, close);
  if (close >= code.length || code[close] !== code[i]) return close;
  return push(reader, 'syntax', close, close + 1);
}

/** Reads a comment at `i`, or returns `i`. Its marks are syntax, its inside text. */
function commentAt(reader: Reader, code: string, i: number): number {
  const mark = code.slice(i, i + 2);
  if (mark !== '//' && mark !== '/*') return i;
  const found = mark === '//' ? lineEnd(code, i + 2) : code.indexOf('*/', i + 2);
  const end = found < 0 ? code.length : found;
  push(reader, 'syntax', i, i + 2);
  if (end > i + 2) push(reader, 'text', i + 2, end);
  return mark === '//' || found < 0 ? end : push(reader, 'syntax', end, end + 2);
}

function codeAt(reader: Reader, code: string, i: number): number {
  const c = code[i] as string;
  const space = stickyLength(SPACE, code, i);
  if (space) return push(reader, 'space', i, i + space);
  const comment = commentAt(reader, code, i);
  if (comment > i) return comment;
  if (c === '"' || c === "'") return delimitedAt(reader, code, i, quotedEnd(code, i, c));
  if (c === '/' && reader.regexOk) return delimitedAt(reader, code, i, regexEnd(code, i));
  const word = stickyLength(WORD, code, i);
  if (word) {
    // After a dot `return` is the name of a property.
    const property = code[i - 1] === '.' && code[i - 2] !== '.';
    reader.regexOk = !property && BEFORE_EXPRESSION.has(code.slice(i, i + word));
    return push(reader, 'word', i, i + word);
  }
  // `a++ / 2` divides and `++/x/.y` does not: what came before still decides.
  if ((c === '+' || c === '-') && code[i + 1] === c) return push(reader, 'syntax', i, i + 2);
  const number = stickyLength(NUMBER, code, i);
  reader.regexOk = !number && c !== ')' && c !== ']';
  if (number) return push(reader, 'number', i, i + number);
  const nested = nestAt(reader, c, i);
  return nested > i ? nested : push(reader, 'syntax', i, i + 1);
}

/**
 * Splits JavaScript source into tokens that cover it end to end: strings,
 * template literals with their `${ }` code, comments, regular expressions
 * told from divisions by the token before, words, numbers and punctuators.
 * It never throws; a literal that is not closed runs to its line end or to
 * the end.
 */
export function tokenizeJs(code: string): CodeToken[] {
  const reader: Reader = { tokens: [], levels: [0], regexOk: true };
  let i = 0;
  while (i < code.length) {
    i = reader.levels.at(-1) === -1 ? templateAt(reader, code, i) : codeAt(reader, code, i);
  }
  return reader.tokens;
}
