import { markHook } from '../../../runtime/hooks.ts';
import { CONNECTION_CALLS, wrapCallbacks } from '../callbacks.ts';
import { addHook, type Proto, patchMethod } from '../classes.ts';
import { loadCopies } from '../copies/load.ts';
import { wrapGetConnection } from './connection.ts';
import { wrapSend } from './send.ts';
import { coreOf } from './shape.ts';

const HOOK = 'mysql2';
const GUARD = 'guard:mysql2';
const SENDERS = ['query', 'execute', 'prepare'];

type Class = { prototype: Proto } | undefined;

interface Mysql2 {
  Connection?: Class;
  Pool?: Class;
  PoolCluster?: Class;
}

/** Patches one class of the driver; `onConnection` as in `wrapGetConnection`. */
function patchClass(proto: Proto | undefined, hook: string, onConnection = (_: unknown) => {}) {
  if (!proto) return;
  for (const method of SENDERS) patchMethod(proto, method, (m) => wrapSend(m, method));
  for (const method of CONNECTION_CALLS) patchMethod(proto, method, wrapCallbacks);
  patchMethod(proto, 'getConnection', (m) => wrapGetConnection(m, onConnection));
  addHook(proto, hook);
}

/**
 * Hooks every `mysql2` the application at `root` can load: connections,
 * pools and pool clusters, callback and promise API alike, since the
 * promise API calls the same classes.
 */
export function hookMysql2(root: string): void {
  const copies = loadCopies<Mysql2>(root, 'mysql2').filter((one) => one.Connection);
  if (!copies.length) markHook(HOOK, 'not-on-disk');
  for (const { Connection, Pool, PoolCluster } of copies) {
    for (const one of [Connection, Pool, PoolCluster]) patchClass(one?.prototype, HOOK);
  }
}

/**
 * `guard()` for `mysql2`: patches the class of the object it is given, so a
 * copy of the driver inside a bundle is covered. A pool does not expose the
 * class of its connections; each one is patched as the pool hands it out.
 */
export function guardMysql2(db: object): void {
  const patchOf = (object: unknown) =>
    patchClass(Object.getPrototypeOf(object) as Proto, GUARD, patchOf);
  patchOf(coreOf(db));
}
