import { rename, stat, unlink } from 'node:fs/promises';

const isGone = (error: unknown): boolean => (error as { code?: string }).code === 'ENOENT';

async function move(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    if (!isGone(error)) throw error;
  }
}

/** The first number no old file has, at most `keep`: a high `keep` costs nothing before it is reached. */
async function firstFree(path: string, keep: number): Promise<number> {
  for (let i = 1; i < keep; i++) {
    const free = await stat(`${path}.${i}`).then(() => false, isGone);
    if (free) return i;
  }
  return keep;
}

/** `path` becomes `path.1`, `path.1` becomes `path.2`, up to `keep`; with `keep` 0 it is deleted. */
export async function shift(path: string, keep: number): Promise<void> {
  if (keep === 0) return unlink(path);
  for (let i = (await firstFree(path, keep)) - 1; i >= 1; i--)
    await move(`${path}.${i}`, `${path}.${i + 1}`);
  await move(path, `${path}.1`);
}
