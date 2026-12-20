import { isBlockedError } from '@pengesa/core';
import { createContext, respondBlocked } from '@pengesa/node/internal';
import type { ErrorMiddleware } from './shapes.ts';

function ruleIdOf(error: unknown): string | undefined {
  const found = error as { ruleId?: unknown; cause?: { ruleId?: unknown } } | null;
  const id = found?.ruleId ?? found?.cause?.ruleId;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Error middleware for the error a sink throws in block mode, to mount
 * after the routes:
 *
 *     app.use(pengesaErrors());
 *
 * The sink has usually answered 403 already; this keeps Express's final
 * handler from treating the block as a crash, which on a response already
 * sent means destroying the socket and cutting the 403 short. Any other
 * error goes to the next error middleware unchanged. On Express 4 an
 * `async` route must pass its error to `next` for it to get here.
 */
export function pengesaErrors(): ErrorMiddleware {
  return function pengesaErrors(error, req, res, next) {
    if (!isBlockedError(error)) return next(error);
    if (res.writableEnded) return;
    // Part of the page went out before the block: a 403 cannot follow it.
    if (res.headersSent) return next(error);
    respondBlocked(createContext(req, res), { ruleId: ruleIdOf(error) });
  };
}
