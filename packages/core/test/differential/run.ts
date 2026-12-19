import { type Case, compare, type Outcome } from './compare.ts';
import { CONTEXTS, type QueryContext } from './contexts.ts';
import { baselineFingerprints, type Fingerprint, type Oracle, openOracle } from './oracle.ts';
import type { PayloadSet } from './payloads.ts';

export type Counts = Record<Outcome, number>;

export interface Report {
  cases: number;
  /** Share of cases where the detector and the engine agree, 0 to 1. */
  agreement: number;
  totals: Counts;
  byContext: Record<string, Counts>;
  bySet: Record<string, Counts>;
  /** Every case that is not an agreement. */
  disagreements: Case[];
}

const emptyCounts = (): Counts => ({
  caught: 0,
  passed: 0,
  'single-token': 0,
  missed: 0,
  'over-blocked': 0,
});

function countIn(groups: Record<string, Counts>, group: string, outcome: Outcome): void {
  const counts = groups[group] ?? emptyCounts();
  counts[outcome]++;
  groups[group] = counts;
}

interface Task {
  context: QueryContext;
  set: string;
  value: string;
}

/** Values the wire protocol cannot carry are left out: a NUL ends the query text. */
function tasksFor(sets: readonly PayloadSet[]): Task[] {
  const tasks: Task[] = [];
  for (const context of CONTEXTS) {
    for (const set of sets) {
      for (const value of set.values) {
        if (value.length > 0 && !value.includes('\0'))
          tasks.push({ context, set: set.name, value });
      }
    }
  }
  return tasks;
}

interface Worker {
  on: Oracle;
  off: Oracle;
}

async function drain(
  worker: Worker,
  queue: Task[],
  baselines: Map<string, Fingerprint[]>,
  out: Case[],
): Promise<void> {
  for (let task = queue.pop(); task; task = queue.pop()) {
    const oracle = task.context.backslashEscapes ? worker.off : worker.on;
    const known = baselines.get(task.context.id) as Fingerprint[];
    out.push(await compare(oracle, known, task.context, task.set, task.value));
  }
}

function summarise(cases: Case[]): Report {
  const totals = emptyCounts();
  const byContext: Record<string, Counts> = {};
  const bySet: Record<string, Counts> = {};
  for (const c of cases) {
    totals[c.outcome]++;
    countIn(byContext, c.context, c.outcome);
    countIn(bySet, c.set, c.outcome);
  }
  const disagreements = cases.filter((c) => c.outcome !== 'caught' && c.outcome !== 'passed');
  const agreement = cases.length ? (totals.caught + totals.passed) / cases.length : 1;
  return { cases: cases.length, agreement, totals, byContext, bySet, disagreements };
}

/** Runs every value of every set through every context, on `sessions` connections. */
export async function runDifferential(
  url: string,
  sets: readonly PayloadSet[],
  sessions = 4,
): Promise<Report> {
  const workers: Worker[] = [];
  for (let i = 0; i < sessions; i++) {
    workers.push({
      on: await openOracle(url, `oracle_on_${i}`, false),
      off: await openOracle(url, `oracle_off_${i}`, true),
    });
  }
  try {
    const first = workers[0] as Worker;
    const baselines = new Map<string, Fingerprint[]>();
    for (const context of CONTEXTS) {
      const oracle = context.backslashEscapes ? first.off : first.on;
      baselines.set(context.id, await baselineFingerprints(oracle, context));
    }
    const queue = tasksFor(sets).reverse();
    const cases: Case[] = [];
    await Promise.all(workers.map((worker) => drain(worker, queue, baselines, cases)));
    return summarise(cases);
  } finally {
    await Promise.all(workers.flatMap((w) => [w.on.close(), w.off.close()]));
  }
}
