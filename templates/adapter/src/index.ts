// Adapter for a framework whose middleware receives a Web `Request` and a
// `next` that runs the rest of the app. Edge-safe: no Node import.
import type { PengesaConfig } from '@pengesa/core';
import { type ClientAddress, pengesa as createGuard, type FetchOptions } from '@pengesa/fetch';
import { serverRules } from '@pengesa/rules';

export type { BlockResponder, PengesaConfig } from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';

/** The framework's middleware shape. Replace with the real one. */
export type Middleware = (
  request: Request,
  next: () => Promise<Response>,
  address?: ClientAddress,
) => Promise<Response>;

/**
 * Returns the pengesa middleware, to mount before any other. The guard is
 * built here, once, so a bad config fails at start-up and not on the first
 * request. Throws only for an invalid configuration.
 */
export function pengesa(config: PengesaConfig = {}, options: FetchOptions = {}): Middleware {
  // Next's CVE rules mean nothing to another framework; see `serverRules`.
  const guard = createGuard(config, { ...options, rules: options.rules ?? serverRules });
  return async (request, next, address) => (await guard.check(request, address)) ?? next();
}
