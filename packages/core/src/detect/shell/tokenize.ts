import { nest, push, type Reader, type ShellToken } from './reader.ts';
import { doubleEnd, expansionLength, isSpace, isWordChar, runEnd } from './scan.ts';

/** Reads the syntax at `i` that every level shares, or returns `i`. */
function sharedAt(reader: Reader, command: string, i: number): number {
  const c = command[i];
  if (c === '\\') return push(reader, 'syntax', i, Math.min(i + 2, command.length));
  if (c === '$' && command[i + 1] === '(') {
    reader.levels.push('substitution');
    return push(reader, 'syntax', i, i + 2);
  }
  if (c === '$') return push(reader, 'syntax', i, i + Math.max(1, expansionLength(command, i)));
  if (c !== '"') return i;
  if (reader.levels.at(-1) === 'double') reader.levels.pop();
  else reader.levels.push('double');
  return push(reader, 'syntax', i, i + 1);
}

/**
 * Reads `'...'`: nothing escapes inside, and the quotes are syntax. Only a
 * backtick that closes a substitution ends it early: the shell looks for that
 * one before it reads the quotes.
 */
function singleAt(reader: Reader, command: string, i: number): number {
  const found = command.indexOf("'", i + 1);
  const close = found < 0 ? command.length : found;
  push(reader, 'syntax', i, i + 1);
  if (reader.backticks) {
    const tick = command.slice(i + 1, close).indexOf('`');
    if (tick >= 0) return tick ? push(reader, 'single', i + 1, i + 1 + tick) : i + 1;
  }
  if (close > i + 1) push(reader, 'single', i + 1, close);
  return close < command.length ? push(reader, 'syntax', close, close + 1) : close;
}

// What a `#` has to follow to start a comment, besides a space.
const BEFORE_COMMENT = '\n;&|()<>`';

/**
 * Reads a comment at `i`, or returns `i`. An apostrophe in one (`# don't`)
 * would otherwise open a string and hide the lines after it. Inside
 * backticks a comment also ends where they do. After a substitution (`$(id)#x`)
 * the word goes on, and `#` is one of its letters.
 */
function commentAt(reader: Reader, command: string, i: number): number {
  if (command[i] !== '#' || reader.closed === i) return i;
  // The shell takes a line continuation out before it looks for words.
  const last = reader.tokens.findLast((t) => command.slice(t.start, t.end) !== '\\\n');
  const starts =
    !last || last.kind === 'space' || BEFORE_COMMENT.includes(command.slice(last.start, last.end));
  if (!starts) return i;
  const stop = reader.levels.at(-1) === 'backtick' ? '\n`' : '\n';
  const end = runEnd(command, i + 1, (c) => !stop.includes(c));
  push(reader, 'syntax', i, i + 1);
  return end > i + 1 ? push(reader, 'comment', i + 1, end) : end;
}

function commandAt(reader: Reader, command: string, i: number): number {
  const c = command[i] as string;
  if (isSpace(c)) return push(reader, 'space', i, runEnd(command, i, isSpace));
  if (isWordChar(c)) return push(reader, 'word', i, runEnd(command, i, isWordChar));
  if (c === "'") return singleAt(reader, command, i);
  const comment = commentAt(reader, command, i);
  if (comment > i) return comment;
  nest(reader, c, i);
  return push(reader, 'syntax', i, i + 1);
}

/**
 * Splits a POSIX shell command into tokens that cover it end to end. It
 * never throws; a quote that is not closed runs to the end.
 */
export function tokenizeShell(command: string): ShellToken[] {
  const reader: Reader = { tokens: [], levels: ['command'], backticks: 0, closed: -1 };
  let i = 0;
  while (i < command.length) {
    const text = reader.levels.at(-1) === 'double' ? doubleEnd(command, i) : i;
    const shared = text > i ? push(reader, 'double', i, text) : sharedAt(reader, command, i);
    if (shared > i) i = shared;
    else if (reader.levels.at(-1) !== 'double') i = commandAt(reader, command, i);
    else {
      // Only a backtick is left.
      nest(reader, '`', i);
      i = push(reader, 'syntax', i, i + 1);
    }
  }
  return reader.tokens;
}
