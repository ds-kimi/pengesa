import { pbkdf2 } from 'node:crypto';
import { appendFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { afterEach, describe, expect, it } from 'vitest';
import { follow } from '../../src/events/read/follow.ts';
import { line, sample, until } from '../support/events.ts';
import { project } from '../support/project.ts';

const stops: Array<() => void> = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

function watch(path: string) {
  const seen: SecurityEvent[] = [];
  stops.push(follow(path, (events) => seen.push(...events), 20));
  return seen;
}

describe('follow', () => {
  // A busy libuv thread pool (a loaded CI runner) delays any background
  // first look at the file past the append; `fs.watchFile` then took the
  // appended file as its starting point and never reported the line.
  it('reports a line appended right after it starts, while the thread pool is busy', async () => {
    const path = join(project({ 'events.jsonl': '' }), 'events.jsonl');
    for (let i = 0; i < 8; i++) pbkdf2('x', 'y', 200_000, 64, 'sha512', () => {});
    const seen = watch(path);
    appendFileSync(path, line(sample()));
    await until(() => seen.length === 1, 2000);
  });

  it('skips what the file held before, and waits for a whole line', async () => {
    const path = join(project({ 'events.jsonl': line(sample({ engine: 'old' })) }), 'events.jsonl');
    const seen = watch(path);
    const next = line(sample({ engine: 'new' }));
    appendFileSync(path, next.slice(0, 10));
    await new Promise((r) => setTimeout(r, 100));
    expect(seen).toEqual([]);
    appendFileSync(path, next.slice(10));
    await until(() => seen.length === 1, 2000);
    expect(seen[0]?.engine).toBe('new');
  });

  it('follows a file written later, and starts again on the new file after a rotation', async () => {
    const root = project({});
    const path = join(root, 'events.jsonl');
    const seen = watch(path);
    writeFileSync(path, line(sample()));
    await until(() => seen.length === 1, 2000);
    renameSync(path, `${path}.1`);
    appendFileSync(path, line(sample()));
    await until(() => seen.length === 2, 2000);
  });
});
