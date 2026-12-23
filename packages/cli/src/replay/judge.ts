import {
  actionFor,
  checkSinkCall,
  compileAllow,
  createEngine,
  type Engine,
  isSkipped,
  normalizeRequest,
  type PengesaConfig,
  parseIp,
  pathReadings,
  type Rule,
  SINK_RULES,
  type SinkCall,
} from '@pengesa/core';
import type { ReplayCase } from './load.ts';

export type Outcome = 'allow' | 'flag' | 'block';

export interface Verdict {
  case: ReplayCase;
  /** What the request layer does, and the rule that decided it. */
  request: Outcome;
  requestRule?: string | undefined;
  /** What the sink check does with the case's sink call, when it has one. */
  sink?: Outcome | undefined;
  sinkRule?: string | undefined;
  /** Why, in the words of the layer that decided (see `atSink`). */
  reason?: string | undefined;
}

/** True when the outcome of the case is that of its sink call, not of its request. */
export function atSink({ request, sink }: Pick<Verdict, 'request' | 'sink'>): boolean {
  return sink === 'block' || (sink === 'flag' && request === 'allow');
}

// Sink calls the replay format knows but no hook makes in a running app
// (HTML, templates, logs, deep merges) are reported, never blocked.
const SINK_RULE_OF: Partial<Record<SinkCall['kind'], { id: string; level: 'stable' | 'preview' }>> =
  {
    sql: SINK_RULES.sqli,
    shell: SINK_RULES.shell,
    argv: SINK_RULES.shell,
    path: SINK_RULES.path,
    nosql: SINK_RULES.nosqli,
    outbound: SINK_RULES.ssrf,
    code: SINK_RULES.code,
    tenant: SINK_RULES.tenant,
  };

/** The sink check for one case, with the config's per-rule settings and allow list applied. */
function judgeSink(engine: Engine, entry: ReplayCase, ip: string | undefined): Partial<Verdict> {
  if (!entry.sink) return {};
  const request = normalizeRequest(entry.request);
  const reason = checkSinkCall(entry.sink, request);
  if (!reason) return { sink: 'allow' };
  const rule = SINK_RULE_OF[entry.sink.kind];
  if (!rule) return { sink: 'flag', sinkRule: `${entry.sink.kind} (no hook)`, reason };
  const skips = compileAllow(engine.config.allow)(
    pathReadings(request.rawPath),
    ip ? parseIp(ip) : null,
  );
  if (isSkipped(skips, rule.id)) return { sink: 'allow' };
  const { action } = actionFor(engine.config, rule.id, rule.level);
  return { sink: action === 'off' ? 'allow' : action, sinkRule: rule.id, reason };
}

/** What the startup line would warn of: a setting with no effect changes no verdict either. */
export function warningsOf(config: PengesaConfig, rules: readonly Rule[]): readonly string[] {
  return createEngine({ ...config, rateLimits: [] }, { rules, sinks: [], env: {} }).config.warnings;
}

/**
 * Runs each case through the request layer and its sink call through the
 * sink check, as a running app with `config` would. Rate limits are left
 * out: replaying a file from one address would trip them and say nothing
 * about the requests. Nothing is sent and no event is written.
 */
export async function judge(
  cases: readonly ReplayCase[],
  config: PengesaConfig,
  rules: readonly Rule[],
): Promise<Verdict[]> {
  const offline = { ...config, rateLimits: [], timeBudgetMs: 60_000 };
  const engine = createEngine(offline, { rules, sinks: [], env: {}, onError: () => {} });
  const verdicts: Verdict[] = [];
  for (const entry of cases) {
    const decision = await engine.inspect(entry.request);
    const rule = decision.blockedBy ?? decision.findings[0];
    const call = judgeSink(engine, entry, decision.ip);
    const request = decision.action;
    const reason = atSink({ request, sink: call.sink }) ? call.reason : rule?.reason;
    verdicts.push({ case: entry, request, requestRule: rule?.ruleId, ...call, reason });
  }
  return verdicts;
}
