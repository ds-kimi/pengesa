import { rename, stat, unlink } from 'node:fs/promises';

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

/**
 * Makes room for `incoming` bytes in `path`: when the file would pass
 * `maxBytes`, it becomes `path.1`, `path.1` becomes `path.2`, and so on up
 * to `keep` old files; the oldest is deleted. With `keep` 0 the file is
 * simply started again.
 */
export async function rotate(
  path: string,
  incoming: number,
  maxBytes: number,
  keep: number,
): Promise<void> {
  const current = await size(path);
  if (current === 0 || current + incoming <= maxBytes) return;
  if (keep === 0) {
    await unlink(path);
    return;
  }
  for (let i = keep - 1; i >= 1; i--) await move(`${path}.${i}`, `${path}.${i + 1}`);
  await move(path, `${path}.1`);
}
