import { mkdtempSync, rmSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { lock } from '../src/events/lock.ts';

it('is held or free, and never an error, while the last holder gives it back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pengesa-file-lock-'));
  const path = join(dir, 'events.jsonl.lock');
  const failed: unknown[] = [];
  const worker = async () => {
    for (let i = 0; i < 200; i++)
      try {
        if (await lock(path)) await unlink(path);
      } catch (error) {
        failed.push(error);
      }
  };
  try {
    await Promise.all(Array.from({ length: 8 }, worker));
    expect(failed).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
