import { type AnyMethod, standIn } from '../../../patched.ts';
import { type Proto, patchMethod } from '../../classes.ts';
import { checkFilters } from '../check.ts';

/** Throws when the first argument of `method`, as `read` gives it, holds an operator of the request. */
export function wrapStep(
  original: AnyMethod,
  method: string,
  hook: string,
  read: (given: unknown) => unknown = (given) => given,
): AnyMethod {
  return standIn(function step(this: unknown, ...args: unknown[]) {
    const given = read(args[0]);
    const blocked =
      given && typeof given === 'object' ? checkFilters([hook], method, [given]) : undefined;
    if (blocked) throw blocked;
    return original.apply(this, args);
  }, original);
}

// What each object adds to a call after it was made. `match`, `project` and
// the other stages of an aggregation all go through `addStage`.
const CURSOR = ['filter', 'addStage'];

export function patchSteps(made: object, methods: readonly string[], hook: string): void {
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
