import type { ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import { blockedResponse } from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { makeInert } from './inert.ts';

function headerOf(context: RequestContext, name: string): string | undefined {
  const value = (context.head.headers as Record<string, string | string[] | undefined>)?.[name];
  return Array.isArray(value) ? value.join(', ') : value;
}

/** What a blocked request is answered with: the default page or `blockResponse`. */
function answerFor(context: RequestContext, ruleId: string | undefined) {
  const path = (context.head.url.split('?')[0] ?? '/').replace(/^[a-z]+:\/\/[^/]*/i, '') || '/';
  return blockedResponse(
    { path, headers: { get: (name) => headerOf(context, name) }, ruleId },
    getRuntime()?.blockResponse,
  );
}

/**
 * Answers a blocked request and closes the response for good: JSON for API
 * clients, a short page for browsers, or what `blockResponse` chose.
 * Returns false when the response has already started, in which case
 * nothing is written.
 */
export function respondBlocked(context: RequestContext, ruleId: string | undefined): boolean {
  const res: ServerResponse | undefined = context.res;
  if (!res || res.headersSent || res.writableEnded || res.destroyed) return false;
  const answer = answerFor(context, ruleId);
  for (const name of res.getHeaderNames()) res.removeHeader(name);
  res.statusCode = answer.status;
  res.setHeader('content-type', answer.contentType);
  res.setHeader('cache-control', 'no-store');
  res.setHeader('connection', 'close');
  res.end(answer.body);
  makeInert(res);
  return true;
}

/**
 * The same answer on an HTTP/2 stream that no handler has seen yet. False
 * when the stream already answered or closed.
 */
export function respondStreamBlocked(
  stream: ServerHttp2Stream,
  context: RequestContext,
  ruleId: string | undefined,
): boolean {
  if (stream.headersSent || stream.destroyed || stream.closed) return false;
  const answer = answerFor(context, ruleId);
  stream.respond({
    ':status': answer.status,
    'content-type': answer.contentType,
    'cache-control': 'no-store',
  });
  stream.end(answer.body);
  return true;
}
