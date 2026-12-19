import type { ServerResponse } from 'node:http';
import { blockedResponse } from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { makeInert } from './inert.ts';

function headerOf(context: RequestContext, name: string): string | undefined {
  const value = (context.head.headers as Record<string, string | string[] | undefined>)?.[name];
  return Array.isArray(value) ? value.join(', ') : value;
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
  const path = (context.head.url.split('?')[0] ?? '/').replace(/^[a-z]+:\/\/[^/]*/i, '') || '/';
  const answer = blockedResponse(
    { path, headers: { get: (name) => headerOf(context, name) }, ruleId },
    getRuntime()?.blockResponse,
  );
  for (const name of res.getHeaderNames()) res.removeHeader(name);
  res.statusCode = answer.status;
  res.setHeader('content-type', answer.contentType);
  res.setHeader('cache-control', 'no-store');
  res.setHeader('connection', 'close');
  res.end(answer.body);
  makeInert(res);
  return true;
}
