/** What a piece of SQL text is, as far as the injection check needs to know. */
export type TokenKind =
  | 'space'
  | 'word'
  | 'number'
  | 'string'
  | 'quoted'
  | 'comment'
  | 'param'
  | 'operator'
  | 'punct'
  | 'unknown';

export interface Token {
  kind: TokenKind;
  /** Offsets in the query; `end` is exclusive. */
  start: number;
  end: number;
  /** Content between the delimiters of a string, quoted name or comment. */
  innerStart: number;
  innerEnd: number;
  /** False when a string, quoted name or comment runs to the end of the query. */
  closed: boolean;
  /** True for a string in which a backslash escapes the next character. */
  backslash: boolean;
}

export interface TokenizeOptions {
  /**
   * Treat a backslash inside a plain `'...'` string as an escape, as Postgres
   * does with `standard_conforming_strings = off`.
   */
  backslashEscapes?: boolean;
}

/** A token with no delimiters: its content is the whole token. */
export function plain(kind: TokenKind, start: number, end: number): Token {
  return { kind, start, end, innerStart: start, innerEnd: end, closed: true, backslash: false };
}

/** A string, quoted name or comment, with the length of its delimiters. */
export function delimited(
  kind: TokenKind,
  start: number,
  scan: { end: number; closed: boolean },
  open: number,
  close: number,
  backslash = false,
): Token {
  const innerEnd = scan.closed ? scan.end - close : scan.end;
  const { end, closed } = scan;
  return { kind, start, end, innerStart: start + open, innerEnd, closed, backslash };
}
