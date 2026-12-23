import type { Env } from '../config/env.ts';
import { resolveConfig } from '../config/resolve.ts';
import type { PengesaConfig, ResolvedConfig } from '../config/types.ts';
import { compileDetectors } from '../detectors/run/compile.ts';
import { warnUnhooked } from '../detectors/run/findings.ts';
import type { Detector } from '../detectors/types.ts';
import { PengesaError, safely } from '../errors.ts';
import { type EventSink, stdoutSink } from '../events/sink.ts';
import { IpList } from '../ip/cidr.ts';
import { compileRestrict } from '../ip/restrict.ts';
import { compileRateLimits } from '../ratelimit/limiter.ts';
import { MemoryStore } from '../ratelimit/memory.ts';
import type { RateLimitStore } from '../ratelimit/store.ts';
import type { RequestLike } from '../request/types.ts';
import { compileAllow } from '../rules/allow.ts';
import type { Decision } from '../rules/decision.ts';
import { unknownIds } from '../rules/ids/index.ts';
import { checkRule, type Phase, type Rule } from '../rules/rule.ts';
import { runtimeProblems } from '../rules/startup.ts';
import { patientStore } from '../stores/patient/store.ts';
import { WaveTracker } from '../waves/tracker.ts';
import { web } from '../web.ts';
import { type Inspector, inspectRequest, inspectUser, recordFailure } from './inspect.ts';
import { checker } from './run.ts';

export interface EngineOptions {
  rules?: readonly Rule[];
  /**
   * Checks written for this application (`defineDetector`). The engine runs
   * those on `request`; the others need the hooks of Node.
   */
  detectors?: readonly Detector[];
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

const LEVELS_IN_OPTIONS =
  "Invalid pengesa options:\n  - rules, in the second argument, is a list of request rules. Settings by rule id, such as { 'sqli.sink': 'block' }, go in rules of the first argument";

function buildInspector(
  config: ResolvedConfig,
  options: EngineOptions,
  onError: (error: unknown) => void,
): Inspector {
  const rules = options.rules ?? [];
  const bad = rules.map(checkRule).filter((p): p is string => p !== undefined);
  if (bad.length)
    throw new PengesaError('PENGESA_CONFIG', `Invalid rules:\n  - ${bad.join('\n  - ')}`);
  const problems = runtimeProblems(config, rules, options.countsFailures === true);
  const text = `Invalid pengesa config:\n  - ${problems.join('\n  - ')}`;
  if (problems.length) throw new PengesaError('PENGESA_CONFIG', text);
  const now = options.now ?? Date.now;
  return {
    config,
    rules,
    detectors: compileDetectors(options.detectors, { config, now, onError }),
    allow: compileAllow(config.allow),
    deny: new IpList(config.denyIps),
    restrict: compileRestrict(config.restrict),
    denyUsers: new Set(config.denyUsers),
    limits: compileRateLimits(config.rateLimits, onError),
    store: options.store ? patientStore(options.store, onError) : new MemoryStore(),
    waves: new WaveTracker(),
    now,
    onError,
  };
}

/**
 * Creates the engine. Config and rule problems throw `PENGESA_CONFIG` here,
 * at startup; after that, `inspect` fails open.
 */
export function createEngine(input: PengesaConfig = {}, options: EngineOptions = {}): Engine {
  const resolved = resolveConfig(input, options.env);
  if (options.rules !== undefined && !Array.isArray(options.rules))
    throw new PengesaError('PENGESA_CONFIG', LEVELS_IN_OPTIONS);
  const warnings = [...resolved.warnings, ...unknownIds(resolved, options.rules ?? [])];
  const config = { ...resolved, warnings };
  const onError = safely(
    options.onError ?? ((error: unknown) => web.console.error('[pengesa]', error)),
  );
  const inspector = buildInspector(config, options, onError);
  warnUnhooked(inspector.detectors, onError);
  const sinks = options.sinks ?? [stdoutSink()];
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
