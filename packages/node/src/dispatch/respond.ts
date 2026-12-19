import type { ServerResponse } from 'node:http';
import { makeInert } from './inert.ts';

/**
 * Answers 403 and closes the response for good. Returns false when the
 * response has already started, in which case nothing is written.
 */
export function respondBlocked(res: ServerResponse | undefined): boolean {
  if (!res || res.headersSent || res.writableEnded || res.destroyed) return false;
  for (const name of res.getHeaderNames()) res.removeHeader(name);
  res.statusCode = 403;
  res.statusMessage = 'Forbidden';
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('connection', 'close');
  res.end('403 Forbidden\n');
  makeInert(res);
  return true;
}
