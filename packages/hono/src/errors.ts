import { type BlockResponder, isBlockedError } from '@pengesa/core';
import { blockedFetchResponse } from '@pengesa/fetch';
import type { HonoContext } from './shapes.ts';

/** Hono's `onError` handler shape. */
export type ErrorHandler = (error: Error, c: HonoContext) => Response | Promise<Response>;

interface HttpError {
  getResponse(): Response;
}

// What Hono does by default: an `HTTPException` answers for itself, anything
// else is logged and becomes a 500.
const honoDefault: ErrorHandler = (error) => {
  if (typeof (error as Partial<HttpError>).getResponse === 'function')
    return (error as unknown as HttpError).getResponse();
  console.error(error);
  return new Response('Internal Server Error', { status: 500 });
};

/**
 * An `onError` handler that answers a pengesa block with a 403 and passes
 * every other error to `fallback` (default: what Hono does). Hono catches a
 * handler's errors before any middleware sees them, so without it a block
 * is logged as a crash and answered with a 500 where pengesa could not
 * answer first (on Node it already has):
 *
 *     app.onError(pengesaErrors());
 */
export function pengesaErrors(
  fallback: ErrorHandler = honoDefault,
  options: { blockResponse?: BlockResponder } = {},
): ErrorHandler {
  return (error, c) => {
    if (!isBlockedError(error)) return fallback(error, c);
    // A driver or `fetch` may wrap the block in an error of its own.
    const found = error as { ruleId?: string; cause?: { ruleId?: string } };
    const ruleId = found.ruleId ?? found.cause?.ruleId;
    return blockedFetchResponse(c.req.raw, ruleId, options.blockResponse);
  };
}
