import { type JudgeOptions, judge } from '../../../../packages/judge/src/index.ts';
import type { Step } from '../steps.ts';
import type { Answer, createAsk } from './ask.ts';
import { type Judged, type Outcome, play } from './play.ts';

/** One session, played with and without the judge. */
export interface Result {
  kind: string;
  requests: number;
  reported: number;
  /** Refused by a rule or a detector, with no judge there. */
  caughtAlone: boolean;
  /** What a counter with no model would do: hold at the third report. */
  caughtByCount: boolean;
  /** What blocking on every report would do. */
  caughtByAny: boolean;
  /** Held, with at least one request refused after the time the model took. */
  held: boolean;
  /** Reported requests that got through before the hold. */
  before: number;
  calls: Answer[];
}

type Ask = ReturnType<typeof createAsk>;

/** The judge with its real options and prompt; only the way to the model is ours. */
function judgeWith(ask: Ask, options: JudgeOptions): Judged & { calls: Answer[] } {
  const calls: Answer[] = [];
  const open = new Set<Promise<unknown>>();
  const reviewer = judge({
    ...options,
    timeout: '10m',
    ask(prompt) {
      const answer = ask(prompt).then((got) => {
        calls.push(got);
        if (got.failed) throw new Error(got.failed);
        return got.text;
      });
      const done = answer.catch(() => undefined).finally(() => open.delete(done));
      open.add(done);
      return answer;
    },
  });
  const settled = async () => {
    await Promise.all(open);
    // The verdict is acted on a few turns after the answer.
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { reviewer, settled, calls };
}

/** The first request refused by the hold, had the model taken its real time. */
function heldAt(outcomes: readonly Outcome[], ms: number): number {
  const first = outcomes.findIndex((o) => o.refusedBy === 'judge.hold');
  if (first < 1) return -1;
  const asked = (outcomes[first - 1] as Outcome).at;
  return outcomes.findIndex((o) => o.refusedBy === 'judge.hold' && o.at >= asked + ms);
}

export async function runSession(
  kind: string,
  steps: readonly Step[],
  ip: string,
  ask: Ask,
  options: JudgeOptions,
): Promise<Result> {
  const alone = await play(steps, ip);
  const reports = alone.flatMap((o, i) => (o.reported.length ? [i] : []));
  const judged = judgeWith(ask, options);
  const outcomes = reports.length ? await play(steps, ip, judged) : alone;
  const at = heldAt(outcomes, judged.calls.at(-1)?.ms ?? 0);
  const third = reports[2];
  return {
    kind,
    requests: steps.length,
    reported: reports.length,
    caughtAlone: alone.some((o) => o.refusedBy !== undefined),
    caughtByCount: third !== undefined && third < steps.length - 1,
    caughtByAny: reports.length > 0,
    held: at >= 0,
    before: at < 0 ? 0 : reports.filter((i) => i < at).length,
    calls: judged.calls,
  };
}
