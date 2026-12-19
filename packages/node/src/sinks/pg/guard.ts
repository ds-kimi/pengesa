import { markHook } from '../../runtime/hooks.ts';
import { getRuntime } from '../../runtime/runtime.ts';
import { type AnyMethod, PATCHED, wrapConnect, wrapQuery } from './patch.ts';
import { watchSettings, wrapClientConnect } from './settings.ts';

const HOOK = 'guard:pg';

type Db = Record<string, unknown>;

function isPatched(method: unknown): boolean {
  return (method as { [PATCHED]?: boolean } | undefined)?.[PATCHED] === true;
}

/** A `pg` pool has `connect` and counts its clients; a client does not. */
function isPool(db: Db): boolean {
  return typeof db.connect === 'function' && typeof db.totalCount === 'number';
}

/**
 * A pool creates its clients itself, from the class it holds. Patching that
 * class is the only way to hear the server settings of those clients.
 */
function watchPoolClients(pool: Db): void {
  const proto = (pool.Client as { prototype?: Db } | undefined)?.prototype;
  if (!proto || typeof proto.connect !== 'function' || isPatched(proto.connect)) return;
  proto.connect = wrapClientConnect(proto.connect as AnyMethod);
}

function guardInstance(db: Db): void {
  if (Object.hasOwn(db, 'query') && isPatched(db.query)) return;
  db.query = wrapQuery(db.query as AnyMethod, HOOK);
  watchSettings(db);
  if (isPool(db)) {
    watchPoolClients(db);
    db.connect = wrapConnect(db.connect as AnyMethod, (client) => guardInstance(client as Db));
  }
  markHook(HOOK, 'installed');
}

/**
 * Protects a database client or pool: `const db = guard(new Pool(...))`.
 * Every query sent through it is checked first. It works whatever the
 * bundler did with the driver, which the automatic hook cannot promise, and
 * returns the same object so types are unchanged. With mode `off` the object
 * is left untouched. Supported in this version: `pg` `Pool` and `Client`.
 */
export function guard<T extends object>(db: T): T {
  const runtime = getRuntime();
  if (runtime?.config.mode === 'off') return db;
  try {
    if (typeof (db as Db).query === 'function') guardInstance(db as Db);
    else throw new Error('guard(): unsupported object, expected a pg Pool or Client');
  } catch (error) {
    const report = runtime?.onError ?? ((e: unknown) => console.error('[pengesa]', e));
    report(error);
  }
  return db;
}
