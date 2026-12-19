export const PATCHED: unique symbol = Symbol.for('pengesa.patched') as never;

/** A patched function, whatever its signature. */
export type AnyMethod = (...args: unknown[]) => unknown;

/** Marks a wrapper so the same function is never wrapped twice. */
export function mark<T extends AnyMethod>(wrapped: T): T {
  Object.defineProperty(wrapped, PATCHED, { value: true });
  return wrapped;
}

export function isPatched(method: unknown): boolean {
  return (method as { [PATCHED]?: boolean } | undefined)?.[PATCHED] === true;
}

/**
 * Marks `wrapped` and gives it the name and arity of the function it
 * replaces: wrappers written by other libraries (graceful-fs, tracing
 * agents) and `util.promisify` read both.
 */
export function standIn<T extends AnyMethod>(wrapped: T, original: AnyMethod): T {
  Object.defineProperty(wrapped, 'name', { value: original.name, configurable: true });
  Object.defineProperty(wrapped, 'length', { value: original.length, configurable: true });
  return mark(wrapped);
}
