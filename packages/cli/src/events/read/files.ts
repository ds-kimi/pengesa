import { existsSync, readFileSync } from 'node:fs';
import type { SecurityEvent } from '@pengesa/core';
import { parseEvents } from './parse.ts';

/**
 * A log file and the files the file sink rotated out of it
 * (`events.jsonl.1`, `.2` ...), oldest first, so events come out in order.
 */
export function withRotated(path: string): string[] {
  const older: string[] = [];
  for (let i = 1; existsSync(`${path}.${i}`); i++) older.unshift(`${path}.${i}`);
  return existsSync(path) ? [...older, path] : older;
}

/** Every event in the files, in file order. Missing files are skipped. */
export function readEvents(paths: readonly string[]): SecurityEvent[] {
  return paths
    .flatMap((path) => withRotated(path))
    .flatMap((file) => parseEvents(readFileSync(file, 'utf8')));
}
