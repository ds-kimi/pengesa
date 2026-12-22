import { open, stat, unlink } from 'node:fs/promises';

/** A lock older than this was left by a process that died: a rotation is a few renames. */
const STALE_MS = 10_000;

/** Creates the lock file; false when another process holds it. */
export async function lock(path: string): Promise<boolean> {
  try {
    await (await open(path, 'wx', 0o600)).close();
    return true;
  } catch (error) {
    if ((error as { code?: string }).code !== 'EEXIST') throw error;
    const since = await stat(path).then((found) => found.mtimeMs, Date.now);
    if (Date.now() - since > STALE_MS) await unlink(path).catch(() => {});
    return false;
  }
}
