import { closeSync, openSync, readSync, statSync } from 'node:fs';
import type { SecurityEvent } from '@pengesa/core';
import { encodingAt } from './encoding.ts';
import { parseEvents } from './parse.ts';

/** How far a file was read. */
export interface Cursor {
  offset: number;
  /** Bytes after the last newline: a text could end inside a letter. */
  rest: Buffer;
  /** Inode of the file read so far; a new one means it was rotated. */
  ino: number;
}

// A line is parsed only once its newline is written: the file sink appends
// whole lines, but another writer (a shell redirect) may not.
function readTo(path: string, cursor: Cursor, size: number): string {
  const buffer = Buffer.alloc(size - cursor.offset);
  const fd = openSync(path, 'r');
  let read: number;
  let encoding: 'utf16le' | 'utf8';
  try {
    encoding = encodingAt(fd);
    read = readSync(fd, buffer, 0, buffer.length, cursor.offset);
  } finally {
    closeSync(fd);
  }
  cursor.offset += read;
  const bytes = Buffer.concat([cursor.rest, buffer.subarray(0, read)]);
  const last = bytes.lastIndexOf('\n', bytes.length, encoding);
  const end = last < 0 ? 0 : last + Buffer.byteLength('\n', encoding);
  cursor.rest = bytes.subarray(end);
  return bytes.toString(encoding, 0, end);
}

/** What was written to the file before the sink renamed it, after the last look. */
function lastLines(path: string, cursor: Cursor): string {
  const old = statSync(`${path}.1`, { throwIfNoEntry: false });
  if (old?.ino !== cursor.ino || old.size <= cursor.offset) return '';
  return readTo(`${path}.1`, cursor, old.size);
}

function newLines(path: string, cursor: Cursor): string {
  const now = statSync(path, { throwIfNoEntry: false });
  if (!now) return '';
  let before = '';
  // Another file (the sink renamed the old one away) or a smaller one
  // (truncated): start again from its first line.
  if (now.ino !== cursor.ino || now.size < cursor.offset) {
    if (now.ino !== cursor.ino) before = lastLines(path, cursor);
    Object.assign(cursor, { offset: 0, rest: Buffer.alloc(0), ino: now.ino });
  }
  return now.size === cursor.offset ? before : before + readTo(path, cursor, now.size);
}

/** The end of the file as it is now; its start when it is not written yet. */
export function endOf(path: string): Cursor {
  const now = statSync(path, { throwIfNoEntry: false });
  return { offset: now?.size ?? 0, rest: Buffer.alloc(0), ino: now?.ino ?? 0 };
}

/**
 * Calls `onEvents` with each event appended to `path` past `cursor`. Polls,
 * because file watching misses renames on some systems and rotation is a
 * rename. Each poll compares the file with what was read so far, not with
 * the previous poll: `fs.watchFile` takes its first look in the background,
 * so a line appended before that look was never reported. Returns the
 * function that stops following.
 */
export function follow(
  path: string,
  onEvents: (events: SecurityEvent[]) => void,
  intervalMs = 500,
  cursor: Cursor = endOf(path),
): () => void {
  const timer = setInterval(() => {
    let text: string;
    try {
      text = newLines(path, cursor);
    } catch {
      // Rotated away between the look and the read: the next poll starts on the new file.
      return;
    }
    const events = parseEvents(text);
    if (events.length) onEvents(events);
  }, intervalMs);
  return () => clearInterval(timer);
}
