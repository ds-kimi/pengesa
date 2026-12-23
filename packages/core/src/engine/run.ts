import type { ResolvedConfig } from '../config/types.ts';
import { createEvent } from '../events/event.ts';
import { type EventSink, emitEvent } from '../events/sink.ts';
import { normalizeRequest } from '../request/normalize.ts';
import type { NormalizedRequest, RequestLike } from '../request/types.ts';
import { ALLOW, type Decision } from '../rules/decision.ts';
import { count, sharedState } from '../state.ts';
import { VERSION } from '../version.ts';
import { inTime } from './budget.ts';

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
    const sent = emitEvent(sinks, event, (sink, error) =>
      report(onError, new Error(`sink ${sink}: ${String(error)}`)),
    );
    await inTime(
      sent,
      'PENGESA_SINK',
      `one of the sinks ${sinks.map(({ name }) => name).join(', ')}`,
    );
  } catch (error) {
    report(onError, error);
  }
}

/** Runs one check on a request; fails open, publishes the outcome. */
export type Checker = (
  request: RequestLike,
  check: (request: NormalizedRequest) => Promise<Decision>,
) => Promise<Decision>;

/** Runs `check` on a request, fails open on error, and publishes the outcome. */
export function checker(
  config: ResolvedConfig,
  sinks: readonly EventSink[],
  onError: (e: unknown) => void,
): Checker {
  return async (request: RequestLike, check: (r: NormalizedRequest) => Promise<Decision>) => {
    if (config.mode === 'off') return ALLOW;
    let normalized: NormalizedRequest | undefined;
    let decision: Decision;
    try {
      normalized = normalizeRequest(request);
      decision = await check(normalized);
      // Without a finding there is no event to say it: `doctor` reads this count.
      if (decision.timedOut) count(sharedState(VERSION), 'request.cut');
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
}
