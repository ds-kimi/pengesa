import { templateTextEnd } from './scan.ts';

/**
 * What a piece of JavaScript is, as far as the injection check needs to
 * know. A request value is harmless only while it stays inside one `text`,
 * `word`, `number` or `space` token.
 */
export type CodeTokenKind =
  /** The inside of a string, template text, comment or regular expression. */
  | 'text'
  /** An identifier or a keyword. */
  | 'word'
  | 'number'
  | 'space'
  /** Quotes, backticks, `${`, comment marks, punctuators: everything with a meaning. */
  | 'syntax';

export interface CodeToken {
  kind: CodeTokenKind;
  /** Offsets in the code; `end` is exclusive. */
  start: number;
  end: number;
}

/**
 * Where the reader is. Each level is -1 inside the text of a template
 * literal, else the count of `{` open in code; the outermost level is
 * code. `regexOk` says whether a `/` here starts a regular expression
 * rather than a division, from the token before it.
 */
export interface Reader {
  tokens: CodeToken[];
  levels: number[];
  regexOk: boolean;
}

export function push(reader: Reader, kind: CodeTokenKind, start: number, end: number): number {
  reader.tokens.push({ kind, start, end });
  return end;
}

/**
 * Follows a backtick or a brace into and out of a template literal.
 * Without the count of braces, the `}` of an object inside `${ }` would end
 * the substitution early and the rest would be read as template text.
 */
export function nestAt(reader: Reader, c: string, i: number): number {
  const { levels } = reader;
  const top = levels.length - 1;
  if (c === '`') levels.push(-1);
  else if (c === '{') levels[top] = (levels[top] as number) + 1;
  else if (c === '}' && levels[top] === 0 && top > 0) levels.pop();
  else if (c === '}') levels[top] = Math.max(0, (levels[top] as number) - 1);
  else return i;
  reader.regexOk = c !== '`';
  return push(reader, 'syntax', i, i + 1);
}

/** Reads template text, its closing backtick, or the `${` that opens code. */
export function templateAt(reader: Reader, code: string, i: number): number {
  const end = templateTextEnd(code, i);
  if (end > i) return push(reader, 'text', i, end);
  if (code[i] === '`') {
    reader.levels.pop();
    reader.regexOk = false;
    return push(reader, 'syntax', i, i + 1);
  }
  reader.levels.push(0);
  reader.regexOk = true;
  return push(reader, 'syntax', i, i + 2);
}
