import { markHook } from '../../../runtime/hooks.ts';
import { type AnyMethod, isPatched } from '../../patched.ts';
import { wrapConnect, wrapQuery } from './patch.ts';
import { watchSettings, wrapClientConnect } from './settings.ts';

const HOOK = 'guard:pg';

type Db = Record<string, unknown>;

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

/** True for a `pg` `Pool` or `Client`, once the other drivers are ruled out. */
export function isPg(db: object): boolean {
  return typeof (db as Db).query === 'function';
}

/** `guard()` for `pg`: patches the object itself, and each client its pool hands out. */
export function guardPg(db: object): void {
  const target = db as Db;
  if (Object.hasOwn(target, 'query') && isPatched(target.query)) return;
  target.query = wrapQuery(target.query as AnyMethod, HOOK);
  watchSettings(target);
  if (isPool(target)) {
    watchPoolClients(target);
    target.connect = wrapConnect(target.connect as AnyMethod, guardPg as (c: unknown) => void);
  }
  markHook(HOOK, 'installed');
}
