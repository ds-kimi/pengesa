import { dirname, join } from 'node:path';
import { markHook } from '../../../runtime/hooks.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { addHook, type Proto, patchMethod } from '../classes.ts';
import { loadFile, resolveDriver } from '../resolve.ts';
import { wrapStatements } from './statements.ts';

const HOOK = '@libsql/client';
const GUARD = 'guard:libsql';
const METHODS = ['execute', 'batch', 'executeMultiple', 'migrate'];
// One file per transport, each with a client and a transaction class.
const FILES: Readonly<Record<string, string[]>> = {
  'sqlite3.js': ['Sqlite3Client', 'Sqlite3Transaction'],
  'http.js': ['HttpClient', 'HttpTransaction'],
  'ws.js': ['WsClient', 'WsTransaction'],
};

function patchClass(proto: Proto | undefined, hook: string): boolean {
  if (typeof proto?.execute !== 'function') return false;
  for (const method of METHODS) patchMethod(proto, method, (m) => wrapStatements(m, method));
  addHook(proto, hook);
  return true;
}

/**
 * Hooks the `@libsql/client` installed in the application at `root`. The
 * package ships a build per module system and the application may load
 * either, so the classes of both are patched, loaded by path.
 */
export function hookLibsql(root: string): void {
  const entry = resolveDriver(root, '@libsql/client/sqlite3');
  const base = dirname(dirname(entry ?? ''));
  let patched = false;
  for (const build of entry ? ['lib-cjs', 'lib-esm'] : []) {
    for (const [file, names] of Object.entries(FILES)) {
      const loaded = loadFile<Record<string, { prototype?: Proto }>>(root, join(base, build, file));
      for (const name of names) patched = patchClass(loaded?.[name]?.prototype, HOOK) || patched;
    }
  }
  if (!patched) markHook(HOOK, 'not-on-disk');
}

/** True for a `@libsql/client` client: `execute`, `batch` and `executeMultiple`. */
export function isLibsql(db: object): boolean {
  const { execute, batch, executeMultiple } = db as Record<string, unknown>;
  return [execute, batch, executeMultiple].every((method) => typeof method === 'function');
}

/**
 * `guard()` for `@libsql/client`: patches the class of the client, and the
 * class of each transaction it opens.
 */
export function guardLibsql(db: object): void {
  const proto = Object.getPrototypeOf(db) as Proto;
  patchClass(proto, GUARD);
  patchMethod(proto, 'transaction', (original: AnyMethod) =>
    standIn(async function transaction(this: unknown, ...args: unknown[]) {
      const opened = await original.apply(this, args);
      patchClass(Object.getPrototypeOf(opened) as Proto, GUARD);
      return opened;
    }, original),
  );
}
