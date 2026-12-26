import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import type { SecurityEvent } from '@pengesa/core';
import { encodingAt, encodingOf } from './encoding.ts';
import { parseEvents } from './parse.ts';

/** Above this a file is read in parts: Node cannot hold 512 MB in one text. */
const WHOLE = 64 * 1024 * 1024;

/**
 * A log file and the files the file sink rotated out of it
 * (`events.jsonl.1`, `.2` ...), oldest first, so events come out in order.
 */
export function withRotated(path: string): string[] {
  const older: string[] = [];
  for (let i = 1; existsSync(`${path}.${i}`); i++) older.unshift(`${path}.${i}`);
  return existsSync(path) ? [...older, path] : older;
}

/** The events in the first `left` bytes of a large file, taken as lines. */
function readParts(file: string, size: number, left: number): SecurityEvent[] {
  const events: SecurityEvent[][] = [];
  const buffer = Buffer.alloc(size);
  const fd = openSync(file, 'r');
  let rest = '';
  let at = 0;
  try {
    const decoder = new StringDecoder(encodingAt(fd));
    const next = () => readSync(fd, buffer, 0, Math.min(size, left - at), at);
    for (let read = next(); read > 0; read = next()) {
      at += read;
      const text = rest + decoder.write(buffer.subarray(0, read));
      const end = text.lastIndexOf('\n') + 1;
      events.push(parseEvents(text.slice(0, end)));
      rest = text.slice(end);
    }
  } finally {
    closeSync(fd);
  }
  events.push(parseEvents(rest));
  return events.flat();
}

/**
 * Every event in the files, oldest first. Missing files are skipped. `ends`
 * says where to stop in a file that is followed from there.
 */
export function readEvents(
  paths: readonly string[],
  whole: number = WHOLE,
  ends?: ReadonlyMap<string, number>,
): SecurityEvent[] {
  const events = paths
    .flatMap((path) => withRotated(path))
    .flatMap((file) => {
      const size = ends?.get(file) ?? statSync(file).size;
      if (size > whole) return readParts(file, whole, size);
      const bytes = readFileSync(file);
      return parseEvents(bytes.toString(encodingOf(bytes), 0, size));
    });
  // Two servers write two files over the same hours: one after the other, the
  // "latest" events would be those of the file named last.
  if (paths.length > 1) events.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  return events;
}

/** A line for each file that is not there: no events in it is no good news. */
export function missing(files: readonly string[], cwd: string): string {
  return files
    .filter((file) => !withRotated(resolve(cwd, file)).length)
    .map((file) => `${file} does not exist: nothing was read from it. fileSink() writes it.\n`)
    .join('');
}
