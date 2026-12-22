import { rename, stat, unlink } from 'node:fs/promises';
import { lock } from './lock.ts';

async function size(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

async function move(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') throw error;
  }
}

async function shift(path: string, keep: number): Promise<void> {
  if (keep === 0) return unlink(path);
  for (let i = keep - 1; i >= 1; i--) await move(`${path}.${i}`, `${path}.${i + 1}`);
  await move(path, `${path}.1`);
}

/**
 * Makes room for `incoming` bytes in `path`: when the file would pass
 * `maxBytes`, it becomes `path.1`, `path.1` becomes `path.2`, and so on up
 * to `keep` old files; the oldest is deleted. With `keep` 0 the file is
 * simply started again.
 *
 * The workers of a cluster write to one file. Two that moved the old files at
 * the same time would each write over what the other had just moved, so one
 * does it and the others go on in the file as it is, a little past its size.
 */
export async function rotate(
  path: string,
  incoming: number,
  maxBytes: number,
  keep: number,
): Promise<void> {
  const isFull = async () => {
    const current = await size(path);
    return current > 0 && current + incoming > maxBytes;
  };
  if (!(await isFull()) || !(await lock(`${path}.lock`))) return;
  try {
    // Another process may have done it between the look and the lock.
    if (await isFull()) await shift(path, keep);
  } finally {
    await unlink(`${path}.lock`).catch(() => {});
  }
}
