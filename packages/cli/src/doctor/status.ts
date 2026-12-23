import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type StatusSnapshot, statusFileFor } from '@pengesa/node/internal';

export interface Status {
  file: string;
  snapshot: StatusSnapshot | undefined;
  /** True when the process that wrote the snapshot still runs. */
  alive: boolean;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to another user.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * The snapshot the running app keeps for `doctor`: from `--status`, else
 * `PENGESA_STATUS_FILE`, else the default file for this folder. A snapshot
 * of another schema or one that does not parse is treated as absent.
 */
export function readStatus(root: string, file?: string): Status {
  // `||`: the app takes an empty PENGESA_STATUS_FILE for none, and writes the default file.
  const path = resolve(root, file || process.env.PENGESA_STATUS_FILE || statusFileFor(root));
  if (!existsSync(path)) return { file: path, snapshot: undefined, alive: false };
  try {
    const snapshot = JSON.parse(readFileSync(path, 'utf8')) as StatusSnapshot;
    if (snapshot.schema !== 1) return { file: path, snapshot: undefined, alive: false };
    return { file: path, snapshot, alive: isAlive(snapshot.pid) };
  } catch {
    return { file: path, snapshot: undefined, alive: false };
  }
}

/** What the last run of the app said of itself, and whether it still runs. */
export function runningApp(root: string): (StatusSnapshot & { alive: boolean }) | undefined {
  const { snapshot, alive } = readStatus(root);
  return snapshot && { ...snapshot, alive };
}
