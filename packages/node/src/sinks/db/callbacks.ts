import type { EventEmitter } from 'node:events';
import { bindEvents } from '../../context/bind.ts';
import { currentContext, runWithContext } from '../../context/context.ts';
import { type AnyMethod, standIn } from '../patched.ts';

// `pg`, `mysql2`, `mysql` and `sqlite3` call back while they read their
// socket or from a native thread. That runs in the context the connection was
// opened in: another request, or none. Whatever the callback does next (a
// query, a file, a command) would be compared with the wrong request or not
// checked at all, so callbacks are tied to the request that made the call.

/** `value` tied to the request being served when it is a function, else as it is. */
export function keepCallback<T>(value: T): T {
  const context = currentContext();
  if (!context || typeof value !== 'function') return value;
  // `this` is passed on: `sqlite3` gives `lastID` and `changes` there.
  return function kept(this: unknown, ...args: unknown[]) {
    if (currentContext() === context) return value.apply(this, args);
    return runWithContext(context, () => value.apply(this, args));
  } as T;
}

/**
 * Ties the listeners of `made`, the emitter a driver returned for one query,
 * to the request that ran it. Anything else is left alone.
 */
export function keepEvents<T>(made: T): T {
  const context = currentContext();
  const { emit, on } = (made ?? {}) as unknown as Partial<EventEmitter>;
  if (context && typeof emit === 'function' && typeof on === 'function') {
    bindEvents(made as unknown as EventEmitter, context);
  }
  return made;
}

/** What a `mysql` or `mysql2` connection does besides queries, and answers from its socket. */
export const CONNECTION_CALLS: readonly string[] = [
  'changeUser',
  'ping',
  'reset',
  'statistics',
  'end',
];

/** Wraps a method that sends no SQL text of its own, for its callbacks alone. */
export function wrapCallbacks(original: AnyMethod): AnyMethod {
  return standIn(function call(this: unknown, ...args: unknown[]) {
    return original.apply(this, args.map(keepCallback));
  }, original);
}
