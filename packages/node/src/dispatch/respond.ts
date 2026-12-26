import type { ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import { type BlockedResponse, blockedResponse, type RateLimitRetry } from '@pengesa/core';

/** What decided a block: its rule, and a rate limit's retry. */
export interface BlockCause {
  ruleId: string | undefined;
  retry?: RateLimitRetry | undefined;
}

import type { RequestContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { makeInert, makeStreamInert } from './inert.ts';
import { readRestFirst } from './layer/socket/linger.ts';

const HOP =
  /^(?:connection|keep-alive|proxy-connection|transfer-encoding|upgrade|http2-settings)$/i;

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

/**
 * What to say of a refused request whose client has left. There is nobody to
 * answer, and it is refused all the same: a client that hung up while a
 * shared store was asked would otherwise reach the handler past its limit.
 */
function refusedForNobody(context: RequestContext): boolean {
  context.refused = true;
  return true;
}

/**
 * Answers a blocked request and closes the response for good: JSON for API
 * clients, a short page for browsers, 429 with retry headers on a rate limit, or what `blockResponse` chose.
 * Returns false when the response has already started, in which case
 * nothing is written.
 */
export function respondBlocked(context: RequestContext, cause?: BlockCause): boolean {
  const res: ServerResponse | undefined = context.res;
  if (!res || res.headersSent || res.writableEnded) return false;
  if (res.destroyed) return refusedForNobody(context);
  const answer = answerFor(context, cause);
  context.refused = true;
  for (const name of res.getHeaderNames()) res.removeHeader(name);
  res.statusCode = answer.status;
  res.setHeader('content-type', answer.contentType);
  res.setHeader('cache-control', 'no-store');
  // HTTP/2 has no such header, and Node warns about it on the console.
  if (!('stream' in res)) {
    res.setHeader('connection', 'close');
    readRestFirst(res.req);
  }
  for (const [name, value] of Object.entries(answer.headers ?? {})) res.setHeader(name, value);
  res.end(answer.body);
  makeInert(res);
  return true;
}

/**
 * The same answer on an HTTP/2 stream. False
 * when the stream already answered.
 */
export function respondStreamBlocked(
  stream: ServerHttp2Stream,
  context: RequestContext,
  cause?: BlockCause,
): boolean {
  if (stream.headersSent) return false;
  if (stream.destroyed || stream.closed) return refusedForNobody(context);
  const answer = answerFor(context, cause);
  // HTTP/2 has no such headers, and Node throws on them.
  const own = Object.entries(answer.headers ?? {}).filter(([name]) => !HOP.test(name));
  context.refused = true;
  stream.respond({
    'content-type': answer.contentType,
    'cache-control': 'no-store',
    ...Object.fromEntries(own),
    ':status': answer.status,
  });
  stream.end(answer.body);
  makeStreamInert(stream);
  return true;
}
