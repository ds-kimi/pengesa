type Handler = (...args: never[]) => unknown;

/**
 * Gives `wrapped` the name and the number of parameters of `handler`. A queue
 * reads the second: Bull waits for `done` when a processor takes two, and BullMQ
 * hands its signal to one that takes three.
 */
export function shapedAs<T extends Handler>(wrapped: T, handler: Handler): T {
  // A handler that is none fails when it is called, not where it is declared.
  if (typeof handler !== 'function') return wrapped;
  const { name, length } = handler;
  Object.defineProperty(wrapped, 'name', { value: name, configurable: true });
  Object.defineProperty(wrapped, 'length', { value: length, configurable: true });
  return wrapped;
}
