import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import type { SecurityEvent } from '@pengesa/core';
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

/** The events of a large file, taken as lines. */
function readParts(file: string, size: number): SecurityEvent[] {
  const events: SecurityEvent[][] = [];
  const buffer = Buffer.alloc(size);
  const decoder = new StringDecoder('utf8');
  const fd = openSync(file, 'r');
  let rest = '';
  try {
    for (let read = readSync(fd, buffer); read > 0; read = readSync(fd, buffer)) {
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

/** Every event in the files, in file order. Missing files are skipped. */
export function readEvents(paths: readonly string[], whole: number = WHOLE): SecurityEvent[] {
  return paths
    .flatMap((path) => withRotated(path))
    .flatMap((file) =>
      statSync(file).size > whole
        ? readParts(file, whole)
        : parseEvents(readFileSync(file, 'utf8')),
    );
}

/** A line for each file that is not there: no events in it is no good news. */
export function missing(files: readonly string[], cwd: string): string {
  return files
    .filter((file) => !withRotated(resolve(cwd, file)).length)
    .map((file) => `${file} does not exist: nothing was read from it. fileSink() writes it.\n`)
    .join('');
}
