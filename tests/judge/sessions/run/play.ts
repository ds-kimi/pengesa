import {
  createEngine,
  type EventSink,
  type Reviewer,
  type SecurityEvent,
} from '../../../../packages/core/src/index.ts';
import { connectReviewer } from '../../../../packages/node/src/review/connect.ts';
import { reviewSink } from '../../../../packages/node/src/review/sink.ts';
import { serverRules } from '../../../../packages/rules/src/index.ts';
import { config, detectors } from '../shop.ts';
import type { Step } from '../steps.ts';

const BROWSER =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const START = Date.UTC(2026, 11, 22, 9);

/** What happened to one request of a session. */
export interface Outcome {
  at: number;
  /** Rules that reported it and let it through. */
  reported: string[];
  /** The rule that refused it. */
  refusedBy: string | undefined;
}

/** The judge under test, and a way to wait for the calls it has started. */
export interface Judged {
  reviewer: Reviewer;
  settled(): Promise<void>;
}

function requestOf(step: Step, ip: string) {
  return {
    method: step.method,
    url: step.url,
    headers: { 'user-agent': BROWSER, host: 'shop.example', 'content-type': 'application/json' },
    body: step.body && JSON.stringify(step.body),
    socketIp: ip,
  };
}

/** The reviewer, shown events that carry the time of the session and not of the run. */
function onClock(reviewer: Reviewer, now: () => number): Reviewer {
  return {
    ...reviewer,
    observe: (client, event) =>
      reviewer.observe(client, { ...event, time: new Date(now()).toISOString() }),
  };
}

/**
 * Plays one session through the request layer, on a clock of its own, with
 * the wiring an application has: engine, detectors, sink, reviewer. Every
 * verdict is in before the next request; the caller takes the time the
 * model needed into account.
 */
export async function play(
  steps: readonly Step[],
  ip: string,
  judged?: Judged,
): Promise<Outcome[]> {
  const clock = { now: START };
  const now = () => clock.now;
  const seen: SecurityEvent[] = [];
  const record: EventSink = { name: 'record', write: (event) => void seen.push(event) };
  const reviewer = judged && onClock(judged.reviewer, now);
  const sinks = reviewer ? [record, reviewSink(reviewer)] : [record];
  const onError = (error: unknown) => {
    throw error;
  };
  const options = { env: {}, rules: serverRules, detectors, sinks, now, countsFailures: true };
  const engine = createEngine(config, { ...options, onError });
  if (reviewer) connectReviewer(reviewer, engine, [], { now, onError: console.error });
  const outcomes: Outcome[] = [];
  for (const step of steps) {
    clock.now += step.after * 1000;
    seen.length = 0;
    const request = requestOf(step, ip);
    const { action, blockedBy, findings } = await engine.inspect(request);
    if (action !== 'block' && step.status >= 400) await engine.countFailure(request);
    await judged?.settled();
    const reported = action === 'flag' ? findings.map((finding) => finding.ruleId) : [];
    outcomes.push({ at: clock.now, reported, refusedBy: blockedBy?.ruleId });
  }
  return outcomes;
}
