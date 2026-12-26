import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeInside } from '../../project/inside.ts';

export const LOCK_FILE = 'pengesa/map.lock.json';

/** One way in as it was when somebody last answered for it. */
export interface LockedWay {
  /**
   * `sql db.query 1f2e3d4c5b6a`: the kind, the call, the digest of what it
   * is given. `uses findInvoice 6a5b4c3d2e1f` is a call that leads to one.
   */
  calls: string[];
  /**
   * The checks of the caller seen on the way. When several ways in have this
   * id, a check is there once for each of them that makes it.
   */
  checks: string[];
  /** Why it needs no detector, in the words of whoever decided it. */
  none?: string;
}

/** What `pengesa/map.lock.json` holds. No source and no line numbers. */
export interface Lock {
  schema: 1;
  ways: Record<string, LockedWay>;
}

/** The lock of the app at `root`; undefined when it has none. Throws when it cannot be read. */
export function readLock(root: string): Lock | undefined {
  const file = join(root, LOCK_FILE);
  if (!existsSync(file)) return undefined;
  const wrong = `${LOCK_FILE} cannot be read. Restore it from git, or delete it and run pengesa forge map --lock.`;
  let lock: Partial<Lock> | null;
  try {
    // Some editors on Windows put a mark in front of the file.
    lock = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as Partial<Lock> | null;
  } catch {
    throw new Error(wrong);
  }
  const ways = Object.values(lock?.ways ?? { missing: undefined });
  const isWay = (way: Partial<LockedWay> | undefined) =>
    Array.isArray(way?.calls) && Array.isArray(way.checks);
  if (lock?.schema !== 1 || !ways.every(isWay)) throw new Error(wrong);
  return lock as Lock;
}

export function writeLock(root: string, ways: Lock['ways']): void {
  const sorted = Object.fromEntries(
    Object.entries(ways).sort(([a], [b]) => (a < b ? -1 : Number(a > b))),
  );
  writeInside(root, LOCK_FILE, `${JSON.stringify({ schema: 1, ways: sorted }, null, 2)}\n`);
}
