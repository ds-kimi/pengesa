import { type Decision, type Engine, safely } from '@pengesa/core';
import { requestLikeOf } from '@pengesa/fetch';
import type { ProxyOptions } from './with-pengesa.ts';

/**
 * Runs the request layer on a `Request`. Undefined, and the request goes on,
 * when the engine fails. A `clientIp` that throws or a body that cannot be
 * read is reported and costs only what needs it: the rest is still checked.
 */
export function inspectorOf(
  engine: Engine,
  options: ProxyOptions,
): (request: Request) => Promise<Decision | undefined> {
  const onError = safely(
    options.onError ?? ((error: unknown) => console.error('[pengesa]', error)),
  );
  const addressOf = (request: Request) => {
    try {
      return options.clientIp?.(request);
    } catch (error) {
      onError(error);
      return undefined;
    }
  };
  const { maxBodyBytes: max, mode } = engine.config;
  return async (request) => {
    // Switched off, it must not hold the request until its body is there.
    if (mode === 'off') return undefined;
    try {
      return await engine.inspect(await requestLikeOf(request, max, addressOf(request), onError));
    } catch (error) {
      onError(error);
      return undefined;
    }
  };
}
