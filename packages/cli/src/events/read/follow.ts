import { closeSync, openSync, readSync, statSync, unwatchFile, watchFile } from 'node:fs';
import type { SecurityEvent } from '@pengesa/core';
import { parseEvents } from './parse.ts';

interface Cursor {
  offset: number;
  rest: string;
  /** Inode of the file read so far; a new one means it was rotated. */
  ino: number;
}

function readFrom(path: string, cursor: Cursor, size: number): string {
  const length = size - cursor.offset;
  const buffer = Buffer.alloc(length);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, buffer, 0, length, cursor.offset);
  } finally {
    closeSync(fd);
  }
  cursor.offset = size;
  return buffer.toString('utf8');
}

// A line is parsed only once its newline is written: the file sink appends
// whole lines, but another writer (a shell redirect) may not.
function newLines(path: string, cursor: Cursor): string {
  let size: number;
  let ino: number;
  try {
    ({ size, ino } = statSync(path));
  } catch {
    return '';
  }
  // Another file (the sink renamed the old one away) or a smaller one
  // (truncated): start again from its first line.
  if (ino !== cursor.ino || size < cursor.offset)
    Object.assign(cursor, { offset: 0, rest: '', ino });
  if (size === cursor.offset) return '';
  const text = cursor.rest + readFrom(path, cursor, size);
  const end = text.lastIndexOf('\n') + 1;
  cursor.rest = text.slice(end);
  return text.slice(0, end);
}

/**
 * Calls `onEvents` with each event appended to `path` from now on. Polls,
 * because file watching misses renames on some systems and rotation is a
 * rename. Returns the function that stops following.
 */
export function follow(
  path: string,
  onEvents: (events: SecurityEvent[]) => void,
  intervalMs = 500,
): () => void {
  const cursor: Cursor = { offset: 0, rest: '', ino: 0 };
  try {
    ({ size: cursor.offset, ino: cursor.ino } = statSync(path));
  } catch {
    // Not written yet: follow from its first line.
  }
  watchFile(path, { interval: intervalMs, persistent: true }, () => {
    const events = parseEvents(newLines(path, cursor));
    if (events.length) onEvents(events);
  });
  return () => unwatchFile(path);
}
