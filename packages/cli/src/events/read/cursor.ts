import { statSync } from 'node:fs';

/** How far a file was read. */
export interface Cursor {
  offset: number;
  /** Bytes after the last newline: a text could end inside a letter. */
  rest: Buffer;
  /** Inode of the file read so far; a new one means it was rotated. */
  ino: bigint;
}

/**
 * Size and inode of a file. On NTFS the inode is past what a number holds, and
 * the file made by a rotation would have the one of the file before it.
 */
export function look(path: string): { size: number; ino: bigint } | undefined {
  const now = statSync(path, { throwIfNoEntry: false, bigint: true });
  return now && { size: Number(now.size), ino: now.ino };
}

/** The end of the file as it is now; its start when it is not written yet. */
export function endOf(path: string): Cursor {
  const now = look(path);
  return { offset: now?.size ?? 0, rest: Buffer.alloc(0), ino: now?.ino ?? 0n };
}
