import { markHook } from '../../../runtime/hooks.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { addHook, type Proto, patchMethod } from '../classes.ts';
import { loadDriver } from '../resolve.ts';
import { checkFilters, detectMongo } from './check.ts';
import { CURSOR_METHODS, FILTER_ARGUMENTS } from './filters.ts';
import { checkTenantOn } from './tenant.ts';

const HOOK = 'mongodb';
const GUARD = 'guard:mongodb';

/**
 * Wraps one `Collection` method so its filters are checked first. A block
 * is a rejected promise, or thrown by the methods that return a cursor.
 */
function wrapMethod(original: AnyMethod, method: string, positions: readonly number[]) {
  return standIn(function call(this: unknown, ...args: unknown[]) {
    const filters = positions.map((at) => args[at]).filter((arg) => arg && typeof arg === 'object');
    const blocked =
      (filters.length ? checkFilters(this, method, filters) : undefined) ??
      checkTenantOn(this, method, args[positions[0] ?? 0]) ??
      detectMongo(this, method, args[positions[0] ?? 0], args[positions[1] ?? -1]);
    if (!blocked) return original.apply(this, args);
    if (CURSOR_METHODS.has(method)) throw blocked;
    return Promise.reject(blocked);
  }, original);
}

function patchClass(proto: Proto | undefined, hook: string): void {
  if (!proto) return;
  for (const [method, positions] of Object.entries(FILTER_ARGUMENTS)) {
    patchMethod(proto, method, (m) => wrapMethod(m, method, positions));
  }
  addHook(proto, hook);
}

/**
 * Hooks the `mongodb` driver the application at `root` uses: its own, or
 * the one Mongoose depends on when the application only installs Mongoose
 * and the package manager does not hoist.
 */
export function hookMongodb(root: string): void {
  type Driver = { Collection?: { prototype: Proto } };
  const driver =
    loadDriver<Driver>(root, 'mongodb') ??
    loadDriver<Driver>(root, 'mongoose/node_modules/mongodb');
  if (driver?.Collection) patchClass(driver.Collection.prototype, HOOK);
  else markHook(HOOK, 'not-on-disk');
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
}
