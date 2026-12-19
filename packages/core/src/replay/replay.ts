import { createEngine, type Engine } from '../engine/engine.ts';
import { normalizeRequest } from '../request/normalize.ts';
import type { Rule } from '../rules/rule.ts';
import { type ReplayReport, summarise } from './report.ts';
import { checkSinkCall } from './sink.ts';
import type { CaseResult, CorpusCase } from './types.ts';

export interface ReplayOptions {
  /** The request-layer rules to replay against, usually the default pack. */
  rules: readonly Rule[];
}

const REPLAY_BUDGET_MS = 60_000;

async function replayCase(engine: Engine, entry: CorpusCase): Promise<CaseResult> {
  const decision = await engine.inspect(entry.request);
  const rules = [...new Set(decision.findings.map((finding) => finding.ruleId))];
  const result: CaseResult = {
    case: entry,
    request: rules.length ? 'flag' : 'allow',
    rules,
    asExpected: false,
  };
  if (entry.sink) {
    const reason = checkSinkCall(entry.sink, normalizeRequest(entry.request));
    result.sink = reason ? 'block' : 'allow';
    if (reason) result.sinkReason = reason;
  }
  result.asExpected = result.request === entry.expect.request && result.sink === entry.expect.sink;
  return result;
}

/**
 * Replays recorded requests through the request layer and, where a case
 * names a sink call, through that sink's check. Nothing is sent anywhere
 * and no event is emitted. The report gives detection and false-positive
 * rates per detector and lists every case that did not go as recorded.
 */
export async function replay(
  cases: readonly CorpusCase[],
  options: ReplayOptions,
): Promise<ReplayReport> {
  // A replay is offline: its report must say what the rules do, not how busy
  // the machine was, so the per-request time budget is taken out of play.
  const config = { mode: 'monitor', timeBudgetMs: REPLAY_BUDGET_MS } as const;
  const engine = createEngine(config, { rules: options.rules, sinks: [], env: {} });
  const results: CaseResult[] = [];
  for (const entry of cases) results.push(await replayCase(engine, entry));
  return summarise(results);
}
