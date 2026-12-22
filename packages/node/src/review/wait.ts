import { clientIp, clientKey, type Finding } from '@pengesa/core';
import { requestOf } from '../context/candidates.ts';
import type { RequestContext } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';

/** Settles with `work`, or after `ms`, whichever comes first. */
async function within(work: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  await Promise.race([work, late]);
  clearTimeout(timer);
}

/**
 * On a route that waits, the verdict on a request that was reported and let
 * through: the finding that refuses it, or undefined to let it go on, which
 * is also the answer when the time is up. Returns undefined at once for
 * every other request. Never rejects.
 */
export function verdictFor(
  runtime: Runtime,
  context: RequestContext,
): Promise<Finding | undefined> | undefined {
  const { review, engine } = runtime;
  if (!review || !context.reported) return undefined;
  try {
    const request = requestOf(context);
    const ip = clientIp(request, runtime.config.trustProxy);
    if (ip === undefined || !review.waits(request.method, request.path)) return undefined;
    return within(review.decide(clientKey(ip)), review.timeoutMs)
      .then(() => (engine.held(ip) ? engine.inspect(context.head, []) : undefined))
      .then((decision) => decision?.blockedBy);
  } catch (error) {
    runtime.onError(error);
    return undefined;
  }
}
