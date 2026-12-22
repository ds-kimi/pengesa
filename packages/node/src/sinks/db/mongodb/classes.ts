import { markHook } from '../../../runtime/hooks.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { addHook, hooksOf, type Proto, patchMethod } from '../classes.ts';
import { loadCopies } from '../copies/load.ts';
import { checkFilters, detectMongo } from './check.ts';
import {
  CLIENT_ARGUMENTS,
  CURSOR_METHODS,
  DB_ARGUMENTS,
  FILTER_ARGUMENTS,
  filtersIn,
  withoutDocument,
} from './filters.ts';
import { noteOperations, wrapBulk } from './steps/bulk.ts';
import { watchCursor } from './steps/cursors.ts';
import { callOnce, isInside } from './steps/once.ts';
import { checkTenantOn } from './tenant.ts';

const HOOK = 'mongodb';
const GUARD = 'guard:mongodb';

/**
 * Wraps one method of a `Collection`, `Db` or `MongoClient` so its filters are checked first. A block
 * is a rejected promise, or thrown by the methods that return a cursor.
 */
function wrapMethod(original: AnyMethod, method: string, positions: readonly number[]) {
  return standIn(function call(this: unknown, ...args: unknown[]) {
    const hooks = hooksOf(this);
    if (isInside()) return watchCursor(original.apply(this, args), hooks[0] ?? HOOK);
    const [first] = args;
    const writes = method === 'bulkWrite' && Array.isArray(first);
    const filters = filtersIn(
      writes ? [first.map(withoutDocument), ...args.slice(1)] : args,
      positions,
    );
    const blocked =
      (filters.length ? checkFilters(hooks, method, filters) : undefined) ??
      checkTenantOn(this, method, args[positions[0] ?? 0]) ??
      detectMongo(this, method, args[positions[0] ?? 0], args[positions[1] ?? -1]);
    if (!blocked && method === 'bulkWrite') noteOperations(args[0]);
    if (!blocked) return watchCursor(callOnce(original, this, args), hooks[0] ?? HOOK);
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
 * Hooks every copy of the `mongodb` driver the application at `root` can
 * load. Mongoose pins its own version, so an application that also installs
 * the driver often has two.
 */
export function hookMongodb(root: string): void {
  type Class = { prototype: Proto };
  type Driver = { Collection?: Class; Db?: Class; MongoClient?: Class };
  const drivers = loadCopies<Driver>(root, 'mongodb', 'mongoose').filter((one) => one.Collection);
  if (!drivers.length) markHook(HOOK, 'not-on-disk');
  for (const { Collection, Db, MongoClient } of drivers) {
    patchClass(Collection?.prototype, HOOK);
    patchClass(Db?.prototype, HOOK, DB_ARGUMENTS);
    patchClass(MongoClient?.prototype, HOOK, CLIENT_ARGUMENTS);
  }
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
