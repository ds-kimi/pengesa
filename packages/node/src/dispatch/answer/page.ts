import { type BlockedResponse, blockedResponse, type RateLimitRetry } from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { getRuntime } from '../../runtime/runtime.ts';

/** What decided a block: its rule, and a rate limit's retry. */
export interface BlockCause {
  ruleId: string | undefined;
  retry?: RateLimitRetry | undefined;
}

function headerOf(context: RequestContext, name: string): string | undefined {
  const value = (context.head.headers as Record<string, string | string[] | undefined>)?.[name];
  return Array.isArray(value) ? value.join(', ') : value;
}

/** What a blocked request is answered with: the default page or `blockResponse`. */
export function answerFor(
  context: RequestContext,
  { ruleId, retry }: BlockCause = { ruleId: undefined },
): BlockedResponse {
  const path = (context.head.url.split('?')[0] ?? '/').replace(/^[a-z]+:\/\/[^/]*/i, '') || '/';
  const answer = blockedResponse(
    { path, headers: { get: (name) => headerOf(context, name) }, ruleId, retry },
    getRuntime()?.blockResponse,
  );
  // HTTP/2 throws on `Content-Type` next to `content-type`, and the request would go on.
  const own = Object.entries(answer.headers ?? {});
  return { ...answer, headers: Object.fromEntries(own.map(([k, v]) => [k.toLowerCase(), v])) };
}
