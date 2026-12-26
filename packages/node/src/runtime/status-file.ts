import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Taken when this module loads, before `install()` hooks `fs`: the snapshot
// must not pass through the `fs` hook, or the hook would count pengesa's own
// write as a real call and report itself active. `writeFileSync` is not
// used because Node implements it with a lookup of `fs.openSync`, which by
// then is the hooked one.
const { closeSync, mkdirSync, openSync, renameSync, unlinkSync, writeSync } = fs;

/**
 * Where the snapshot of the application at `root` goes by default: the
 * temporary folder, so nothing lands in the project or its file watcher,
 * under a name both the app and the CLI derive from the same folder.
 */
export function statusFileFor(root: string): string {
  const folder = resolve(root);
  // One folder there, but `c:` or `C:` as the shell or the editor that started the process wrote it.
  const name = process.platform === 'win32' ? folder.toLowerCase() : folder;
  const hash = createHash('sha256').update(name).digest('hex').slice(0, 16);
  return join(tmpdir(), `pengesa-status-${hash}.json`);
}

/**
 * The file to write, or undefined for none. Off by default in production and
 * under a test runner: a server should not write files nobody asked for.
 * `PENGESA_STATUS_FILE` turns it on anywhere.
 */
export function statusTarget(option: string | false | undefined, root: string): string | undefined {
  if (option !== undefined) return option || undefined;
  const fromEnv = process.env.PENGESA_STATUS_FILE;
  if (fromEnv) return fromEnv;
  const env = process.env.NODE_ENV;
  return env === 'production' || env === 'test' ? undefined : statusFileFor(root);
}

/**
 * Puts `body` in place of `file` at once. The name it is written under first
 * is new each time: every process of a cluster writes this file, and in a
 * shared temporary folder a name known in advance could be a link that
 * somebody left there, to a file of this user.
 */
export function replaceFile(file: string, body: string): void {
  mkdirSync(join(file, '..'), { recursive: true });
  const draft = `${file}.${randomUUID()}.tmp`;
  const fd = openSync(draft, 'wx', 0o600);
  try {
    writeSync(fd, body);
    closeSync(fd);
    renameSync(draft, file);
  } catch (error) {
    unlinkSync(draft);
    throw error;
  }
}

const HELD = new Set(['EPERM', 'EACCES', 'EBUSY']);

/**
 * True when Windows did not let the file be replaced, as it does while
 * another process has it open: `pengesa doctor`, the dashboard, a virus
 * scanner, or another worker that writes it too.
 */
export function isHeld(error: unknown): boolean {
  const { code = '', syscall } = error as NodeJS.ErrnoException;
  return syscall === 'rename' && HELD.has(code);
}
