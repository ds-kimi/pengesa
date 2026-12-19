import type { Fetch, Guard } from '@pengesa/fetch';
import { addressOf } from './address.ts';
import type { HonoContext, HonoOptions, Middleware, Next } from './shapes.ts';

/** Runs the rest of the chain; the Node entry wraps it in a sink context. */
export type Continue = (c: HonoContext, next: Next) => Promise<void>;

/** What differs between the Node entry and the Edge one. */
export interface Runtime {
  /**
   * True when the request layer already ran for this request: on a Node
   * server it runs at HTTP dispatch, and a second pass would count rate
   * limits twice and report twice.
   */
  inspected(): boolean;
  run: Continue;
}

// Which guard inspected a request, so `safeFetch(c)` checks against the
// same configuration without the app passing the guard around.
const guards = new WeakMap<Request, Guard>();

function addressFor(c: HonoContext, options: HonoOptions) {
  try {
    return options.clientIp ? options.clientIp(c) : addressOf(c);
  } catch {
    // A failing address callback costs the rate limits, not the request.
    return undefined;
  }
}

/** The middleware: request layer first, then the app unless it blocked. */
export function createMiddleware(guard: Guard, options: HonoOptions, runtime: Runtime): Middleware {
  return async function pengesa(c, next) {
    if (!runtime.inspected()) {
      guards.set(c.req.raw, guard);
      const blocked = await guard.check(c.req.raw, addressFor(c, options));
      if (blocked) return blocked;
    }
    await runtime.run(c, next);
    return undefined;
  };
}

/**
 * The guarded `fetch` for the request of `c`. A request the guard did not
 * inspect gets `fetcher` itself: outside pengesa, or on Node where the
 * connect-level check already covers every outbound call.
 */
export function guardedFetchOf(c: HonoContext, fetcher: Fetch): Fetch {
  return guards.get(c.req.raw)?.fetch(c.req.raw, fetcher) ?? fetcher;
}
