import {
  type BlockResponder,
  createEngine,
  type EngineOptions,
  type PengesaConfig,
} from '@pengesa/core';
import { blockedFetchResponse, requestLikeOf } from '@pengesa/fetch';
import { rulesFor, type Versions } from '@pengesa/rules';

export interface ProxyOptions extends Omit<EngineOptions, 'env' | 'now'> {
  /**
   * Installed versions, so the CVE rules a version has fixed are left out.
   * The Edge runtime cannot read `package.json`; without them every CVE
   * rule runs and keeps to shapes that are an attack on any version.
   */
  versions?: Versions;
  /** Chooses the answer to a blocked request. */
  blockResponse?: BlockResponder;
  /**
   * Client address from a source your platform guarantees, such as a header
   * your own edge network sets and strips from incoming requests. Without
   * it the address is unknown on Edge, and rate limits count nothing.
   */
  clientIp?: (request: Request) => string | undefined;
}

/** A `proxy` / `middleware` function: anything that takes the request first. */
export type ProxyHandler<A extends unknown[], R> = (request: Request, ...rest: A) => R;

export type WithPengesa = <A extends unknown[], R>(
  handler?: ProxyHandler<A, R>,
  config?: PengesaConfig,
  options?: ProxyOptions,
) => (request: Request, ...rest: A) => Promise<Response | Awaited<R> | undefined>;

/**
 * Builds `withPengesa` for one runtime. `inspected` says whether the
 * request layer already ran for the request being served: on a Node server
 * it runs at HTTP dispatch, and inspecting a second time would count rate
 * limits twice and report twice.
 */
export function createWithPengesa(inspected: () => boolean): WithPengesa {
  return (handler, config = {}, options = {}) => {
    const rules = options.rules ?? rulesFor(options.versions);
    const engine = createEngine(config, { ...options, rules });
    const max = engine.config.maxBodyBytes;
    return async (request, ...rest) => {
      if (!inspected()) {
        // A failing `clientIp` or an unreadable body lets the request through.
        const decision = await Promise.resolve()
          .then(() => requestLikeOf(request, max, options.clientIp?.(request)))
          .then((like) => engine.inspect(like))
          .catch(() => undefined);
        if (decision?.action === 'block')
          return blockedFetchResponse(
            request,
            decision.blockedBy?.ruleId,
            options.blockResponse,
            decision.blockedBy?.retry,
          );
      }
      // `await` unwraps a promise R, which the declared type says as `Awaited<R>`.
      return (handler ? await handler(request, ...rest) : undefined) as never;
    };
  };
}
