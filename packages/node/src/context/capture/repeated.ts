import type { IncomingMessage } from 'node:http';
import type { UserValue } from '@pengesa/core';

// Credentials: never matched against a sink, as in the request itself.
const SKIPPED = new Set(['cookie', 'authorization', 'proxy-authorization']);

/**
 * How many header lines the request has that `req.headers` does not show
 * one by one. Zero for nearly every request, which is then done.
 */
export function hiddenLines(req: IncomingMessage): number {
  const repeated = (req.rawHeaders?.length ?? 0) / 2 - Object.keys(req.headers).length;
  return Math.max(repeated, 0) + (req.rawTrailers?.length ?? 0) / 2;
}

/**
 * Header values that `req.headers` hides: Node joins a header sent twice
 * into one string, or keeps only the first, while `headersDistinct` and
 * `rawHeaders` give the application each one. Trailers, which arrive after
 * the body, are values of the request as well.
 */
export function hiddenValues(req: IncomingMessage): UserValue[] {
  const out: UserValue[] = [];
  // An HTTP/2 request has no `headersDistinct`: its repeated headers are
  // joined before any code sees them.
  for (const [key, list] of Object.entries(req.headersDistinct ?? {})) {
    if (!list || list.length < 2 || SKIPPED.has(key)) continue;
    for (const value of list) out.push({ source: 'header', key, value });
  }
  for (const [key, value] of Object.entries(req.trailers ?? {})) {
    if (value !== undefined) out.push({ source: 'header', key, value });
  }
  return out;
}
