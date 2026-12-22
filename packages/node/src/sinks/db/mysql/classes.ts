import { markHook } from '../../../runtime/hooks.ts';
import type { AnyMethod } from '../../patched.ts';
import { CONNECTION_CALLS, wrapCallbacks } from '../callbacks.ts';
import { addHook, ownerOf, type Proto, patchMethod } from '../classes.ts';
import { wrapGetConnection } from '../mysql2/connection.ts';
import { loadDriver } from '../resolve.ts';
import { wrapQuery } from './query.ts';

const HOOK = 'mysql';
const GUARD = 'guard:mysql';

type Class = { prototype: Proto; createQuery?: unknown };

/** Patches `query` where the class of a connection defines it. */
function patchConnection(proto: Proto | undefined, hook: string): void {
  const owner = ownerOf(proto, 'query');
  const createQuery = (owner?.constructor as Class | undefined)?.createQuery;
  if (!proto || typeof createQuery !== 'function') return;
  patchMethod(proto, 'query', (m) => wrapQuery(m, createQuery as never));
  for (const method of CONNECTION_CALLS) patchMethod(proto, method, wrapCallbacks);
  addHook(proto, hook);
}

/** Keeps the context of the caller through a pool's queue. */
function patchPool(proto: Proto | undefined): void {
  patchMethod(proto, 'getConnection', (m) => wrapGetConnection(m, () => {}));
}

/**
 * Hooks the classic `mysql` driver installed in the application at `root`.
 * A pool's connections inherit from `Connection`, and a pool query ends in
 * one of them, so patching that class covers pools and clusters.
 */
export function hookMysql(root: string): void {
  const Connection = loadDriver<Class>(root, 'mysql/lib/Connection');
  if (!Connection?.prototype) {
    markHook(HOOK, 'not-on-disk');
    return;
  }
  patchConnection(Connection.prototype, HOOK);
  patchPool(loadDriver<Class>(root, 'mysql/lib/Pool')?.prototype);
  patchPool(loadDriver<Class>(root, 'mysql/lib/PoolCluster')?.prototype);
}

/**
 * `guard()` for `mysql`: patches the class of a connection, or of each
 * connection a pool or cluster hands out. The pool's own `getConnection` is
 * wrapped on the object, since its class may already carry the automatic
 * hook's wrapper, which does not know this guard.
 */
export function guardMysql(db: object): void {
  const onConnection = (one: unknown) =>
    patchConnection(Object.getPrototypeOf(one) as Proto, GUARD);
  const pool = db as { getConnection?: AnyMethod };
  if (typeof pool.getConnection !== 'function') {
    patchConnection(Object.getPrototypeOf(db) as Proto, GUARD);
    return;
  }
  pool.getConnection = wrapGetConnection(pool.getConnection, onConnection);
  markHook(GUARD, 'installed');
}
