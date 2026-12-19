import { nest, push, type Reader, type ShellToken } from './reader.ts';
import { expansionLength, isDoubleChar, isSpace, isWordChar, runEnd } from './scan.ts';

/** Reads the syntax at `i` that every level shares, or returns `i`. */
function sharedAt(reader: Reader, command: string, i: number): number {
  const c = command[i];
  if (c === '\\') return push(reader, 'syntax', i, Math.min(i + 2, command.length));
  if (c === '$' && command[i + 1] === '(') {
    reader.levels.push('command');
    return push(reader, 'syntax', i, i + 2);
  }
  if (c === '$') return push(reader, 'syntax', i, i + Math.max(1, expansionLength(command, i)));
  if (c !== '"') return i;
  if (reader.levels.at(-1) === 'double') reader.levels.pop();
  else reader.levels.push('double');
  return push(reader, 'syntax', i, i + 1);
}

/** Reads `'...'`: nothing escapes inside, and the quotes are syntax. */
function singleAt(reader: Reader, command: string, i: number): number {
  const found = command.indexOf("'", i + 1);
  const close = found < 0 ? command.length : found;
  push(reader, 'syntax', i, i + 1);
  if (close > i + 1) push(reader, 'single', i + 1, close);
  return close < command.length ? push(reader, 'syntax', close, close + 1) : close;
}

function commandAt(reader: Reader, command: string, i: number): number {
  const c = command[i] as string;
  if (isSpace(c)) return push(reader, 'space', i, runEnd(command, i, isSpace));
  if (isWordChar(c)) return push(reader, 'word', i, runEnd(command, i, isWordChar));
  if (c === "'") return singleAt(reader, command, i);
  nest(reader.levels, c);
  return push(reader, 'syntax', i, i + 1);
}

/**
 * Splits a POSIX shell command into tokens that cover it end to end. It
 * never throws; a quote that is not closed runs to the end.
 */
export function tokenizeShell(command: string): ShellToken[] {
  const reader: Reader = { tokens: [], levels: ['command'] };
  let i = 0;
  while (i < command.length) {
    const shared = sharedAt(reader, command, i);
    if (shared > i) i = shared;
    else if (reader.levels.at(-1) !== 'double') i = commandAt(reader, command, i);
    else if (command[i] === '`') {
      nest(reader.levels, '`');
      i = push(reader, 'syntax', i, i + 1);
    } else i = push(reader, 'double', i, runEnd(command, i, isDoubleChar));
  }
  return reader.tokens;
}
