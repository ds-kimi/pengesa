import { markHook } from '../../../runtime/hooks.ts';
import { wrapCallbacks } from '../callbacks.ts';
import { addHook, type Proto, patchMethod } from '../classes.ts';
import { loadDriver } from '../resolve.ts';
import { wrapCall } from './call.ts';

const HOOK = 'sqlite3';
const GUARD = 'guard:sqlite3';

// Every method of `Database` that takes SQL. `Statement` methods only bind
// values to SQL that `prepare` already saw.
const METHODS = ['prepare', 'run', 'get', 'all', 'each', 'map', 'exec'];

/** Methods of `Database` that take no SQL and call back from the driver's thread. */
const CALLS = ['wait', 'close', 'loadExtension'];

function patchClass(proto: Proto | undefined, hook: string): void {
  if (!proto) return;
  for (const method of METHODS) patchMethod(proto, method, (m) => wrapCall(m, method));
  for (const method of CALLS) patchMethod(proto, method, wrapCallbacks);
  addHook(proto, hook);
}

/** Hooks the `sqlite3` installed in the application at `root`. */
export function hookSqlite3(root: string): void {
  const sqlite3 = loadDriver<{ Database?: { prototype?: Proto } }>(root, 'sqlite3');
  if (sqlite3?.Database?.prototype) patchClass(sqlite3.Database.prototype, HOOK);
  else markHook(HOOK, 'not-on-disk');
}

/** True for a `sqlite3` database: asynchronous, with `each` and `serialize`. */
export function isSqlite3(db: object): boolean {
  const { each, serialize, prepare } = db as Record<string, unknown>;
  return [each, serialize, prepare].every((method) => typeof method === 'function');
}

/** `guard()` for `sqlite3`: patches the class of the database it is given. */
export function guardSqlite3(db: object): void {
  patchClass(Object.getPrototypeOf(db) as Proto, GUARD);
}
