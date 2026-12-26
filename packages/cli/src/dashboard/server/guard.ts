import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * True when the request names this server by a loopback name. A web page
 * the user visits can point its own hostname at 127.0.0.1 (DNS rebinding)
 * and read the dashboard; checking `Host` is what stops that.
 */
export function isLocalHost(req: IncomingMessage, port: number): boolean {
  const host = (req.headers.host ?? '').toLowerCase();
  // A browser leaves out the port of `http:`.
  const named = port === 80 && !/:\d+$/.test(host) ? `${host}:80` : host;
  return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(named);
}

/** Hashing first makes the comparison constant-time whatever the lengths. */
export function sameSecret(given: string, expected: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Headers of every answer. The page shows attack payloads: the policy
 * allows only the page's own script and style (by nonce) and requests to
 * itself, so a payload that slipped past escaping still could not run.
 */
export function secureHeaders(res: ServerResponse, nonce: string): void {
  res.setHeader(
    'content-security-policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  );
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('cache-control', 'no-store');
}
