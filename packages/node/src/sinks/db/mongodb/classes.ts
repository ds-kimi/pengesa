import { markHook } from '../../../runtime/hooks.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { addHook, hooksOf, type Proto, patchMethod } from '../classes.ts';
import { loadDriver } from '../resolve.ts';
import { checkFilters, detectMongo } from './check.ts';
import { watchCursor, wrapBulk } from './cursors.ts';
import {
  CLIENT_ARGUMENTS,
  CURSOR_METHODS,
  DB_ARGUMENTS,
  FILTER_ARGUMENTS,
  filtersIn,
} from './filters.ts';
import { checkTenantOn } from './tenant.ts';

const HOOK = 'mongodb';
const GUARD = 'guard:mongodb';

/**
 * Wraps one method of a `Collection`, `Db` or `MongoClient` so its filters are checked first. A block
 * is a rejected promise, or thrown by the methods that return a cursor.
 */
function wrapMethod(original: AnyMethod, method: string, positions: readonly number[]) {
  return standIn(function call(this: unknown, ...args: unknown[]) {
    const filters = filtersIn(args, positions);
    const hooks = hooksOf(this);
    const blocked =
      (filters.length ? checkFilters(hooks, method, filters) : undefined) ??
      checkTenantOn(this, method, args[positions[0] ?? 0]) ??
      detectMongo(this, method, args[positions[0] ?? 0], args[positions[1] ?? -1]);
    if (!blocked) return watchCursor(original.apply(this, args), hooks[0] ?? HOOK);
    if (CURSOR_METHODS.has(method)) throw blocked;
    return Promise.reject(blocked);
  }, original);
}

function patchClass(proto: Proto | undefined, hook: string, methods = FILTER_ARGUMENTS): void {
  if (!proto) return;
  for (const [method, positions] of Object.entries(methods)) {
    patchMethod(proto, method, (m) => wrapMethod(m, method, positions));
  }
  for (const method of ['initializeOrderedBulkOp', 'initializeUnorderedBulkOp']) {
    patchMethod(proto, method, (m) => wrapBulk(m, hook));
  }
  addHook(proto, hook);
}

/**
 * Hooks the `mongodb` driver the application at `root` uses: its own, or
 * the one Mongoose depends on when the application only installs Mongoose
 * and the package manager does not hoist.
 */
export function hookMongodb(root: string): void {
  type Class = { prototype: Proto };
  type Driver = { Collection?: Class; Db?: Class; MongoClient?: Class };
  const driver =
    loadDriver<Driver>(root, 'mongodb') ??
    loadDriver<Driver>(root, 'mongoose/node_modules/mongodb');
  if (!driver?.Collection) {
    markHook(HOOK, 'not-on-disk');
    return;
  }
  patchClass(driver.Collection.prototype, HOOK);
  patchClass(driver.Db?.prototype, HOOK, DB_ARGUMENTS);
  patchClass(driver.MongoClient?.prototype, HOOK, CLIENT_ARGUMENTS);
}

interface Mongo {
  collectionName?: unknown;
  find?: unknown;
  collection?: (name: string) => object;
  db?: (name?: string) => Mongo;
  connect?: unknown;
}

/** True for a `MongoClient`, a `Db` or a `Collection`. */
export function isMongodb(db: object): boolean {
  const { collectionName, find, collection, db: open, connect } = db as Mongo;
  if (typeof collectionName === 'string' && typeof find === 'function') return true;
  if (typeof collection === 'function' && 'databaseName' in db) return true;
  return typeof open === 'function' && typeof connect === 'function';
}

/**
 * `guard()` for MongoDB. Every collection of a client is an object of one
 * class; it is read from a collection handle, which costs no round trip,
 * and patched.
 */
export function guardMongodb(db: object): void {
  const mongo = db as Mongo;
  const database = typeof mongo.collection === 'function' ? mongo : mongo.db?.();
  const collection = typeof mongo.collectionName === 'string' ? mongo : database?.collection?.('_');
  patchClass(Object.getPrototypeOf(collection) as Proto, GUARD);
  if (database && 'databaseName' in database) {
    patchClass(Object.getPrototypeOf(database) as Proto, GUARD, DB_ARGUMENTS);
  }
  if (typeof mongo.db === 'function') {
    patchClass(Object.getPrototypeOf(mongo) as Proto, GUARD, CLIENT_ARGUMENTS);
  }
}
