import { appendFileSync, renameSync, type StatSyncOptions } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { follow } from '../../src/events/read/follow.ts';
import { line, sample, until } from '../support/events.ts';
import { project } from '../support/project.ts';

// Ids as NTFS gives them after a few dozen files: next to each other, and past
// 2^53, where a number stands for both.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  const ids = new Map<bigint, bigint>();
  const statSync = (path: string, options: StatSyncOptions = {}) => {
    const now = fs.statSync(path, { ...options, bigint: true });
    if (!now) return undefined;
    const real = BigInt(now.ino);
    const ino = ids.get(real) ?? 2n ** 60n + BigInt(ids.size);
    ids.set(real, ino);
    return options.bigint ? { size: now.size, ino } : { size: Number(now.size), ino: Number(ino) };
  };
  return { ...fs, statSync };
});

it('sees a rotation when the ids of both files differ in their last digit', async () => {
  const path = join(project({ 'events.jsonl': line(sample({ engine: 'old' })) }), 'events.jsonl');
  const seen: string[] = [];
  const stop = follow(path, (events) => seen.push(...events.map(({ engine }) => engine)), 20);
  appendFileSync(path, line(sample({ engine: 'last' })));
  renameSync(path, `${path}.1`);
  appendFileSync(path, line(sample({ engine: 'one' })) + line(sample({ engine: 'two' })));
  await until(() => seen.length === 3, 2000).finally(stop);
  expect(seen).toEqual(['last', 'one', 'two']);
});
