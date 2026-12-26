import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const isRefused = (error: unknown): boolean =>
  process.platform === 'win32' && (error as NodeJS.ErrnoException).code === 'EPERM';

/**
 * A link at `path`. Windows refuses a symbolic one to a user without the right to make it,
 * but lets anybody make a junction. `lstat` and `realpath` read that as a link too, also
 * one to a file, which cannot be opened through it: see `CAN_LINK_FILES`.
 */
export function link(target: string, path: string): void {
  try {
    symlinkSync(target, path);
  } catch (error) {
    if (!isRefused(error)) throw error;
    symlinkSync(target, path, 'junction');
  }
}

function linksFiles(): boolean {
  const folder = mkdtempSync(join(tmpdir(), 'pengesa-link-'));
  try {
    writeFileSync(join(folder, 'file'), '');
    symlinkSync(join(folder, 'file'), join(folder, 'link'));
    return true;
  } catch (error) {
    if (!isRefused(error)) throw error;
    return false;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Whether a file can be read through a link this user makes. A test that needs it has a twin with a folder. */
export const CAN_LINK_FILES: boolean = linksFiles();
