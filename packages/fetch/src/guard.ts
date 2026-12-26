import {
  type BlockResponder,
  compileOutboundAllow,
  createEngine,
  type Decision,
  type EngineOptions,
  type PengesaConfig,
  type RequestLike,
  type ResolvedConfig,
  safely,
  stdoutSink,
  tellWarnings,
} from '@pengesa/core';
import { serverRules } from '@pengesa/rules';
import { type ClientAddress, createInspection } from './inbound/inspect.ts';
import { blockedFetchResponse } from './inbound/respond.ts';
import { type Fetch, guardFetch } from './outbound/fetch.ts';
import { createReporter } from './outbound/report.ts';

export interface FetchOptions extends Omit<EngineOptions, 'now'> {
  /** Chooses the answer to a blocked request. */
  blockResponse?: BlockResponder;
}

/** The request layer for one Fetch-API server, built once at startup. */
export interface Guard {
  readonly config: ResolvedConfig;
  /**
   * Runs the request layer. `address` comes from your platform
   * (`event.getClientAddress()` in SvelteKit, for example); without it rate
   * limits count nothing. Never throws: on an internal error it allows.
   */
  inspect(request: Request, address?: ClientAddress): Promise<Decision>;
  /** Like `inspect`, but returns the response to send when the request is blocked. */
  check(request: Request, address?: ClientAddress): Promise<Response | undefined>;
  /**
   * A `fetch` that refuses to call a non-public host named by a value of
   * `request`. Use it wherever a request value can steer an outbound call.
   */
  fetch(request: Request, fetcher?: Fetch): Fetch;
  /**
   * What `inspect` read of `request`, body included, for an adapter that
   * hands the same values to the sink layer instead of reading the body
   * twice. Undefined for a request that was not inspected.
   */
  read(request: Request): RequestLike | undefined;
}

const platformFetch: Fetch = (input, init) => globalThis.fetch(input, init);

/**
 * Builds the guard. Rules default to the pack for servers that are not
 * Next.js. Throws `PENGESA_CONFIG` here, at startup, for a bad config.
 */
export function pengesa(config: PengesaConfig = {}, options: FetchOptions = {}): Guard {
  const sinks = options.sinks ?? [stdoutSink()];
  const onError = safely(
    options.onError ?? ((error: unknown) => console.error('[pengesa]', error)),
  );
  const rules = options.rules ?? serverRules;
  const engine = createEngine(config, { ...options, sinks, onError, rules });
  tellWarnings(engine.config, rules);
  const report = createReporter(engine.config, sinks, onError);
  const { inspect, normalized, read } = createInspection(engine, onError);
  const list = engine.config.outboundAllow;
  const outboundAllow = list && compileOutboundAllow(list);
  return {
    config: engine.config,
    inspect,
    async check(request, address) {
      const decision = await inspect(request, address);
      if (decision.action !== 'block') return undefined;
      return blockedFetchResponse(
        request,
        decision.blockedBy?.ruleId,
        options.blockResponse,
        decision.blockedBy?.retry,
      );
    },
    fetch: (request, fetcher = platformFetch) => {
      if (engine.config.mode === 'off') return fetcher;
      return guardFetch(fetcher, () => normalized(request), report, outboundAllow, onError);
    },
    read,
  };
}
