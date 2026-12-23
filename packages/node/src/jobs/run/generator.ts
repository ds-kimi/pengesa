import { AsyncLocalStorage } from 'node:async_hooks';

type Steps = AsyncGenerator<unknown, unknown, unknown>;

/** True for what an `async function*` returns, and nothing built on one. */
function isGenerator(value: unknown): value is Steps {
  return Object.prototype.toString.call(value) === '[object AsyncGenerator]';
}

/**
 * The generator of a tool that answers in parts, as the AI SDK allows. Its code
 * runs when the caller asks for the next part, by then outside the tool's
 * context, where nothing would be checked. Anything else is returned as it is.
 */
export function keepContext<R>(result: R): R {
  if (!isGenerator(result)) return result;
  const inTool = AsyncLocalStorage.snapshot();
  const steps: Steps = result;
  const { next, return: end, throw: fail } = steps;
  Object.assign(steps, {
    next: (value: unknown) => inTool(() => next.call(steps, value)),
    return: (value: unknown) => inTool(() => end.call(steps, value)),
    throw: (error: unknown) => inTool(() => fail.call(steps, error)),
  });
  return result;
}
