import type { Env } from '../config/env.ts';
import { resolveConfig } from '../config/resolve.ts';
import type { PengesaConfig, ResolvedConfig } from '../config/types.ts';
import { PengesaError } from '../errors.ts';
import { createEvent } from '../events/event.ts';
import { type EventSink, emitEvent, stdoutSink } from '../events/sink.ts';
import { IpList } from '../ip/cidr.ts';
import { compileRestrict } from '../ip/restrict.ts';
import { compileRateLimits } from '../ratelimit/limiter.ts';
import { MemoryStore } from '../ratelimit/memory.ts';
import type { RateLimitStore } from '../ratelimit/store.ts';
import { normalizeRequest } from '../request/normalize.ts';
import type { NormalizedRequest, RequestLike } from '../request/types.ts';
import { compileAllow } from '../rules/allow.ts';
import { ALLOW, type Decision } from '../rules/decision.ts';
import { checkRule, type Phase, type Rule } from '../rules/rule.ts';
import { web } from '../web.ts';
import { type Inspector, inspectRequest, inspectUser, recordFailure } from './inspect.ts';
import { checker } from './run.ts';

export interface EngineOptions {
  rules?: readonly Rule[];
  store?: RateLimitStore;
  /** Default: one stdout JSON sink. */
  sinks?: readonly EventSink[];
  env?: Env;
  /** Wall clock for rate limits, in ms. */
  now?: () => number;
  /**
   * True when the runtime reports finished responses (`countFailure`), so
   * `count: 'failures'` limits can work. Default false: such a limit is
   * then a config error.
   */
  countsFailures?: boolean;
  /** Internal errors (fail open) and sink failures. Default: `console.error`. */
  onError?: (error: unknown) => void;
}

export interface Engine {
  readonly config: ResolvedConfig;
  /** Inspects a request. Never throws and never rejects: on error it allows. */
  inspect(request: RequestLike, phases?: readonly Phase[]): Promise<Decision>;
  /**
   * Runs the checks that need the user (`deny.users`, rate limits keyed by
   * user) once the application named it. Never rejects: on error it allows.
   */
  inspectUser(request: RequestLike, user: string): Promise<Decision>;
  /** Counts a failed response against `count: 'failures'` limits. Never rejects. */
  countFailure(request: RequestLike, user?: string): Promise<void>;
}

function buildInspector(config: ResolvedConfig, options: EngineOptions): Inspector {
  const rules = options.rules ?? [];
  const bad = rules.map(checkRule).filter((p): p is string => p !== undefined);
  if (bad.length)
    throw new PengesaError('PENGESA_CONFIG', `Invalid rules:\n  - ${bad.join('\n  - ')}`);
  const failures = config.rateLimits.findIndex((limit) => limit.count === 'failures');
  if (failures >= 0 && !options.countsFailures)
    throw new PengesaError(
      'PENGESA_CONFIG',
      `Invalid pengesa config:\n  - rateLimits[${failures}].count "failures" needs to see the response status, which only Node does (install, register, the adapters on Node); use count "all" here`,
    );
  return {
    config,
    rules,
    allow: compileAllow(config.allow),
    deny: new IpList(config.denyIps),
    restrict: compileRestrict(config.restrict),
    denyUsers: new Set(config.denyUsers),
    limits: compileRateLimits(config.rateLimits),
    store: options.store ?? new MemoryStore(),
    now: options.now ?? Date.now,
  };
}

/**
 * Creates the engine. Config and rule problems throw `PENGESA_CONFIG` here,
 * at startup; after that, `inspect` fails open.
 */
export function createEngine(input: PengesaConfig = {}, options: EngineOptions = {}): Engine {
  const config = resolveConfig(input, options.env);
  const inspector = buildInspector(config, options);
  const sinks = options.sinks ?? [stdoutSink()];
  const onError = options.onError ?? ((error: unknown) => web.console.error('[pengesa]', error));
  const run = checker(config, sinks, onError);
  return {
    config,
    inspect: (request, phases = ['request', 'body']) =>
      run(request, (normalized) => inspectRequest(inspector, normalized, phases)),
    inspectUser: (request, user) =>
      run(request, (normalized) => inspectUser(inspector, normalized, user)),
    countFailure: (request, user) => recordFailure(inspector, request, user).catch(onError),
  };
}
