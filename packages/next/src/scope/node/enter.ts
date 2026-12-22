import type { RateLimitRetry, RequestLike } from '@pengesa/core';
import type { RequestContext } from '@pengesa/node';
import { detectRequest, type Runtime } from '@pengesa/node/internal';
import { actionHeaders } from '../headers.ts';
import { argsAsJson } from '../values.ts';

/** A context for a request that was not seen at dispatch (no `res` to answer on). */
export function contextOf(like: RequestLike): RequestContext {
  const bytes = like.body === undefined ? undefined : Buffer.from(like.body);
  return {
    head: { ...like, body: undefined },
    res: undefined,
    body: {
      chunks: bytes ? [bytes] : [],
      bytes: bytes?.length ?? 0,
      truncated: Boolean(like.bodyTruncated),
    },
  };
}

/**
 * Starts the context the guard runs in when dispatch did not (a platform
 * where the HTTP server cannot be hooked), after the request layer and the
 * application's `request` detectors. Returns the rule id (and a rate
 * limit's retry) when one of them blocks it.
 */
export async function enter(
  runtime: Runtime,
  like: RequestLike,
): Promise<RequestContext | { ruleId: string; retry: RateLimitRetry | undefined }> {
  const decision = runtime.inspectsRequests ? await runtime.engine.inspect(like) : undefined;
  if (decision?.action === 'block')
    return { ruleId: decision.blockedBy?.ruleId ?? 'blocked', retry: decision.blockedBy?.retry };
  const context = contextOf(like);
  const refused = detectRequest(runtime, context);
  return refused ? { ruleId: refused.ruleId, retry: undefined } : context;
}

/** The values of a server action as a request: its headers and its arguments as a JSON body. */
export async function actionRequest(args: readonly unknown[]): Promise<RequestLike> {
  const headers = (await actionHeaders()) ?? new Headers();
  const body = argsAsJson(args);
  headers.set('content-type', 'application/json');
  return { method: 'POST', url: '/', headers, body };
}
