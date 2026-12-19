import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * Where the snapshot of the application at `root` goes by default: the
 * temporary folder, so nothing lands in the project or its file watcher,
 * under a name both the app and the CLI derive from the same folder.
 */
export function statusFileFor(root: string): string {
  const hash = createHash('sha256').update(resolve(root)).digest('hex').slice(0, 16);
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
