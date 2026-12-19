import { isBlockedError } from '@pengesa/core';
import type { FastifyReplyLike, RouteOptionsLike } from './shapes.ts';

type Handler = (this: unknown, request: unknown, reply: FastifyReplyLike) => unknown;

/** True when the error is a block pengesa has already answered with a 403. */
function answered(error: unknown, reply: FastifyReplyLike): boolean {
  return isBlockedError(error) && reply.raw.writableEnded;
}

/**
 * Wraps a route handler so that a block at a sink, already answered with a
 * 403, ends the request quietly. Left alone, Fastify logs it at error
 * level as "Promise errored, but reply.sent = true was set", which reads
 * as a crash. A sync handler stays sync, so one that answers later through
 * `reply.send` keeps working.
 */
function wrap(handler: Handler): Handler {
  return function pengesaRoute(this: unknown, request, reply) {
    let result: unknown;
    try {
      result = handler.call(this, request, reply);
    } catch (error) {
      if (answered(error, reply)) return undefined;
      throw error;
    }
    if (!(result instanceof Promise)) return result;
    return result.catch((error: unknown) => {
      if (answered(error, reply)) return undefined;
      throw error;
    });
  };
}

/** `onRoute` hook: every route added after the plugin gets the wrapper. */
export function onRoute(route: RouteOptionsLike): void {
  if (typeof route.handler === 'function') route.handler = wrap(route.handler as Handler);
}
