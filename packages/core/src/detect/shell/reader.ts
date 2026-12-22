/**
 * What a piece of a POSIX shell command is, as far as the injection check
 * needs to know. A request value is harmless only while it stays inside one
 * `word`, one `single`, one `double` or one `comment` token: those are the
 * places where the shell reads text as text.
 */
export type ShellTokenKind =
  /** Unquoted run without any character the shell gives a meaning to. */
  | 'word'
  /** Content between single quotes: nothing in it is special. */
  | 'single'
  /** A run inside double quotes without `$`, a backtick or a backslash. */
  | 'double'
  /** The text of a comment, up to the end of its line. */
  | 'comment'
  | 'space'
  /** Quotes, operators, globs, escapes, expansions: everything with a meaning. */
  | 'syntax';

export interface ShellToken {
  kind: ShellTokenKind;
  /** Offsets in the command; `end` is exclusive. */
  start: number;
  end: number;
}

/**
 * Where the reader is. `command` is command level, entered again by `$(`
 * and `(`; `backtick` is command level inside backticks; `double` is inside
 * double quotes.
 */
export type Level = 'command' | 'backtick' | 'double';

export interface Reader {
  tokens: ShellToken[];
  /** Innermost level last. */
  levels: Level[];
  /** How many of them are backticks: counted, since a client can nest thousands. */
  backticks: number;
}

export function push(reader: Reader, kind: ShellTokenKind, start: number, end: number): number {
  reader.tokens.push({ kind, start, end });
  return end;
}

/**
 * Follows a parenthesis or a backtick into and out of a nested command.
 * Without the count of plain parentheses, the `)` of `$( (a) b)` would end
 * the substitution one level early and `b` would be read as quoted text.
 */
export function nest(reader: Reader, c: string): void {
  const { levels } = reader;
  const top = levels.at(-1);
  if (c === '(') levels.push('command');
  else if (c === ')' && top === 'command' && levels.length > 1) levels.pop();
  else if (c === '`' && top === 'backtick') {
    levels.pop();
    reader.backticks--;
  } else if (c === '`') {
    levels.push('backtick');
    reader.backticks++;
  }
}
