import { type AnyMethod, standIn } from '../../patched.ts';
import { type Proto, patchMethod } from '../classes.ts';
import { checkFilters } from './check.ts';

/** Throws when the first argument of `method` holds an operator of the request. */
function wrapStep(original: AnyMethod, method: string, hook: string): AnyMethod {
  return standIn(function step(this: unknown, ...args: unknown[]) {
    const [given] = args;
    const blocked =
      given && typeof given === 'object' ? checkFilters([hook], method, [given]) : undefined;
    if (blocked) throw blocked;
    return original.apply(this, args);
  }, original);
}

// What each object adds to a call after it was made. `match`, `project` and
// the other stages of an aggregation all go through `addStage`.
const CURSOR = ['filter', 'addStage'];
const BULK_FIND = ['update', 'updateOne', 'arrayFilters'];

function patchSteps(made: object, methods: readonly string[], hook: string): void {
  const proto = Object.getPrototypeOf(made) as Proto;
  for (const method of methods) patchMethod(proto, method, (m) => wrapStep(m, method, hook));
}

/**
 * Checks what is added to a cursor later: `find().filter(...)` replaces the
 * filter, `aggregate().match(...)` adds a stage. The classes are only sure to
 * be the application's own copy when read from a cursor it made.
 */
export function watchCursor<T>(cursor: T, hook: string): T {
  if (cursor && typeof cursor === 'object') patchSteps(cursor, CURSOR, hook);
  return cursor;
}

/** Wraps `initializeOrderedBulkOp()`: checks each `find(...)` of the bulk and its updates. */
export function wrapBulk(original: AnyMethod, hook: string): AnyMethod {
  return standIn(function initialize(this: unknown, ...args: unknown[]) {
    const bulk = original.apply(this, args) as object;
    patchMethod(Object.getPrototypeOf(bulk) as Proto, 'find', (find) =>
      wrapStep(
        function steps(this: unknown, selector: unknown) {
          const made = find.call(this, selector) as object;
          patchSteps(made, BULK_FIND, hook);
          return made;
        },
        'find',
        hook,
      ),
    );
    return bulk;
  }, original);
}
