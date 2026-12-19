// Entry for runtimes without Node's HTTP server: Workers, Bun, Deno,
// Vercel Edge. Must not import Node code. There is no sink to hook here,
// so this is the request layer plus `safeFetch` for outbound calls.
import type { PengesaConfig } from '@pengesa/core';
import { pengesa as createGuard, type Fetch } from '@pengesa/fetch';
import { createMiddleware, guardedFetchOf } from '../middleware.ts';
import type { HonoContext, HonoOptions, Middleware } from '../shapes.ts';
import { edgeRuntime, platformFetch } from './runtime.ts';

export type { BlockResponder, PengesaConfig } from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';
export type { ClientAddress, Fetch } from '@pengesa/fetch';
export { type ErrorHandler, pengesaErrors } from '../errors.ts';
export { engineVersion, part } from '../part.ts';
export type { HonoContext, HonoOptions, Middleware, Next } from '../shapes.ts';

/**
 * The pengesa middleware for Hono, to mount first:
 *
 *     app.use(pengesa({ mode: 'monitor' }));
 *
 * Throws only for an invalid configuration, when it is called.
 */
export function pengesa(config: PengesaConfig = {}, options: HonoOptions = {}): Middleware {
  return createMiddleware(createGuard(config, options), options, edgeRuntime);
}

/**
 * A `fetch` for outbound calls that a request value can steer. It refuses
 * a host that a value of this request named and that is not public. On
 * these runtimes the host is judged by its text; see docs/limits.md.
 */
export function safeFetch(c: HonoContext, fetcher: Fetch = platformFetch): Fetch {
  return guardedFetchOf(c, fetcher);
}

/**
 * No database driver is hooked on these runtimes; returns its argument, so
 * code shared with a Node build keeps one import.
 */
export function guard<T extends object>(db: T): T {
  return db;
}
