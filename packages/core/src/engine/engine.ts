import type { Env } from '../config/env.ts';
import { resolveConfig } from '../config/resolve.ts';
import type { PengesaConfig, ResolvedConfig } from '../config/types.ts';
import { PengesaError } from '../errors.ts';
import { createEvent } from '../events/event.ts';
import { type EventSink, emitEvent, stdoutSink } from '../events/sink.ts';
import { IpList } from '../ip/cidr.ts';
import { compileRateLimits } from '../ratelimit/limiter.ts';
import { MemoryStore } from '../ratelimit/memory.ts';
import type { RateLimitStore } from '../ratelimit/store.ts';
import { normalizeRequest } from '../request/normalize.ts';
import type { NormalizedRequest, RequestLike } from '../request/types.ts';
import { compileAllow } from '../rules/allow.ts';
import { ALLOW, type Decision } from '../rules/decision.ts';
import { checkRule, type Phase, type Rule } from '../rules/rule.ts';
import { web } from '../web.ts';
import { type Inspector, inspectRequest } from './inspect.ts';

export interface EngineOptions {
  rules?: readonly Rule[];
  store?: RateLimitStore;
  /** Default: one stdout JSON sink. */
  sinks?: readonly EventSink[];
  env?: Env;
  /** Wall clock for rate limits, in ms. */
  now?: () => number;
  /** Internal errors (fail open) and sink failures. Default: `console.error`. */
  onError?: (error: unknown) => void;
}

export interface Engine {
  readonly config: ResolvedConfig;
  /** Inspects a request. Never throws and never rejects: on error it allows. */
  inspect(request: RequestLike, phases?: readonly Phase[]): Promise<Decision>;
}

function buildInspector(config: ResolvedConfig, options: EngineOptions): Inspector {
  const rules = options.rules ?? [];
  const bad = rules.map(checkRule).filter((p): p is string => p !== undefined);
  if (bad.length)
    throw new PengesaError('PENGESA_CONFIG', `Invalid rules:\n  - ${bad.join('\n  - ')}`);
  return {
    config,
    rules,
    allow: compileAllow(config.allow),
    deny: new IpList(config.denyIps),
    limits: compileRateLimits(config.rateLimits),
    store: options.store ?? new MemoryStore(),
    now: options.now ?? Date.now,
  };
}

function report(onError: (error: unknown) => void, error: unknown): void {
  try {
    onError(error);
  } catch {
    // An error reporter that throws must not break the request either.
  }
}

/** Reports rule errors and sends the event for a flag, a block or an error. */
async function publish(
  decision: Decision,
  request: NormalizedRequest,
  config: ResolvedConfig,
  sinks: readonly EventSink[],
  onError: (error: unknown) => void,
): Promise<void> {
  try {
    if (decision.ruleErrors)
      report(onError, new Error(`rules failed: ${decision.ruleErrors.join('; ')}`));
    if (!decision.findings.length && !decision.error) return;
    const event = createEvent(decision, request, config.mode);
    await emitEvent(sinks, event, (sink, error) =>
      report(onError, new Error(`sink ${sink}: ${String(error)}`)),
    );
  } catch (error) {
    report(onError, error);
  }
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
  const inspect = async (request: RequestLike, phases: readonly Phase[] = ['request', 'body']) => {
    if (config.mode === 'off') return ALLOW;
    let normalized: NormalizedRequest | undefined;
    let decision: Decision;
    try {
      normalized = normalizeRequest(request);
      decision = await inspectRequest(inspector, normalized, phases);
    } catch (error) {
      report(onError, error);
      decision = {
        action: 'allow',
        findings: [],
        error: String((error as Error)?.message ?? error),
      };
    }
    if (normalized) await publish(decision, normalized, config, sinks, onError);
    return decision;
  };
  return { config, inspect };
}
