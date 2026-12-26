import { open, stat, unlink } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

/** A lock older than this was left by a process that died: a rotation is a few renames. */
const STALE_MS = 10_000;

/**
 * Creates the lock file; false when another process holds it.
 *
 * Windows answers EPERM, not EEXIST, while the file of the last holder is being
 * deleted. That is over in a moment, where a folder nobody may write to stays
 * refused: only the second is an error, and an error here costs the event.
 */
export async function lock(path: string, tries = 10): Promise<boolean> {
  try {
    await (await open(path, 'wx', 0o600)).close();
    return true;
  } catch (error) {
    const { code } = error as { code?: string };
    if (code === 'EPERM' && process.platform === 'win32' && tries > 1) {
      await wait(1);
      return lock(path, tries - 1);
    }
    if (code !== 'EEXIST') throw error;
    const since = await stat(path).then((found) => found.mtimeMs, Date.now);
    if (Date.now() - since > STALE_MS) await unlink(path).catch(() => {});
    return false;
  }
}
