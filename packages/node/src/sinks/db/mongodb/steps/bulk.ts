import { type AnyMethod, standIn } from '../../../patched.ts';
import { type Proto, patchMethod } from '../../classes.ts';
import { withoutDocument } from '../filters.ts';
import { patchSteps, wrapStep } from './cursors.ts';

/** What `bulk.find(...)` returns takes the update later. */
const AFTER_FIND = ['update', 'updateOne', 'arrayFilters'];

// `collection.bulkWrite(list)` hands each operation of the list to `raw`,
// sometimes after it connected. Each one is let through there once: an
// operation the application changes and uses again is looked at again.
const looked = new WeakSet<object>();

/** Remembers the operations of a `bulkWrite` that was checked and goes on. */
export function noteOperations(operations: unknown): void {
  if (!Array.isArray(operations)) return;
  for (const one of operations) if (one && typeof one === 'object') looked.add(one);
}

function wrapFind(find: AnyMethod, hook: string): AnyMethod {
  const steps = function (this: unknown, selector: unknown) {
    const made = find.call(this, selector) as object;
    patchSteps(made, AFTER_FIND, hook);
    return made;
  };
  return wrapStep(steps, 'find', hook);
}

function wrapRaw(raw: AnyMethod, hook: string): AnyMethod {
  const checked = wrapStep(raw, 'raw', hook, withoutDocument);
  return standIn(function add(this: unknown, operation: unknown) {
    const known = looked.delete(operation as object);
    return (known ? raw : checked).call(this, operation);
  }, raw);
}

/** Wraps `initializeOrderedBulkOp()`: checks each `find(...)` of the bulk, its updates, and `raw(...)`. */
export function wrapBulk(original: AnyMethod, hook: string): AnyMethod {
  return standIn(function initialize(this: unknown, ...args: unknown[]) {
    const bulk = original.apply(this, args) as object;
    const proto = Object.getPrototypeOf(bulk) as Proto;
    patchMethod(proto, 'find', (find) => wrapFind(find, hook));
    patchMethod(proto, 'raw', (raw) => wrapRaw(raw, hook));
    return bulk;
  }, original);
}
