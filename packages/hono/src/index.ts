// Entry for Node (`@hono/node-server`). Installing hooks the HTTP server and
// the sinks, as for Express; the middleware covers what dispatch did not.
import type { PengesaConfig } from '@pengesa/core';
import { pengesa as createGuard, type Fetch } from '@pengesa/fetch';
import { currentContext, type InstallOptions, install } from '@pengesa/node';
import { serverRules } from '@pengesa/rules';
import { createMiddleware, guardedFetchOf } from './middleware.ts';
import { continueInContext } from './node/enter.ts';
import type { HonoContext, HonoOptions, Middleware } from './shapes.ts';

export type { BlockResponder, PengesaConfig } from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';
export type { ClientAddress, Fetch } from '@pengesa/fetch';
export {
  guard,
  guardJob,
  guardTool,
  hookReport,
  setTenant,
  setUser,
  untrusted,
  withoutTenant,
} from '@pengesa/node';
export { type ErrorHandler, pengesaErrors } from './errors.ts';
export { engineVersion, part } from './part.ts';
export type { HonoContext, HonoOptions, Middleware, Next } from './shapes.ts';

/** Options of the Node entry: those of the middleware and of the installation. */
export type HonoNodeOptions = HonoOptions & Omit<InstallOptions, keyof HonoOptions>;

/**
 * Installs pengesa and returns the middleware to mount first:
 *
 *     app.use(pengesa({ mode: 'monitor' }));
 *
 * The request layer then runs at HTTP dispatch and the middleware only
 * passes the request on. When dispatch is not hooked it runs the request
 * layer itself and starts the context the sinks read. When pengesa was
 * already installed, by a preload file for example, that installation is
 * kept, and gets the request rules if it had none. Throws only for an invalid configuration.
 */
export function pengesa(config: PengesaConfig = {}, options: HonoNodeOptions = {}): Middleware {
  const rules = options.rules ?? serverRules;
  install(config, { ...options, rules });
  // On Node the detectors run with the hooks `install` put in place.
  const { detectors: _, ...rest } = options;
  // The answers are seen at dispatch, and a limit on failures counts them there.
  const countsFailures = options.hooks?.dispatch !== false;
  const guard = createGuard(config, { countsFailures, ...rest, rules });
  return createMiddleware(guard, options, {
    inspected: () => currentContext() !== undefined,
    run: continueInContext(guard),
  });
}

/**
 * `fetch` for outbound calls a request value can steer. On Node the
 * connect-level check covers every outbound call already, so inside a
 * request seen at dispatch this is `fetcher` itself.
 */
export function safeFetch(c: HonoContext, fetcher: Fetch = globalThis.fetch): Fetch {
  return guardedFetchOf(c, fetcher);
}
