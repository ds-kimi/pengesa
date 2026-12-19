import type { SqlDialect } from '../../src/index.ts';
import { type Case, compare, type Outcome } from './compare.ts';
import type { QueryContext } from './contexts.ts';
import { baselineFingerprints, type Fingerprint, type Oracle } from './oracle.ts';
import type { PayloadSet } from './payloads.ts';

export type Counts = Record<Outcome, number>;

/** One database engine and the places a value is tried in. */
export interface Subject {
  dialect: SqlDialect;
  contexts: readonly QueryContext[];
  /** What a backslash does in a plain string when a context does not say. */
  backslashDefault: boolean;
  /** Opens session number `session` with the given backslash behaviour. */
  open(session: number, backslashEscapes: boolean): Promise<Oracle>;
}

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
function tasksFor(contexts: readonly QueryContext[], sets: readonly PayloadSet[]): Task[] {
  const tasks: Task[] = [];
  for (const context of contexts) {
    for (const set of sets) {
      for (const value of set.values) {
        if (value.length > 0 && !value.includes('\0'))
          tasks.push({ context, set: set.name, value });
      }
    }
  }
  return tasks;
}

/** One session per backslash behaviour. */
interface Worker {
  escapes: Oracle;
  plain: Oracle;
}

interface Run {
  subject: Subject;
  queue: Task[];
  baselines: Map<string, Fingerprint[]>;
  out: Case[];
}

const escapesIn = (subject: Subject, context: QueryContext) =>
  context.backslashEscapes ?? subject.backslashDefault;

async function drain(worker: Worker, run: Run): Promise<void> {
  for (let task = run.queue.pop(); task; task = run.queue.pop()) {
    const backslashEscapes = escapesIn(run.subject, task.context);
    const oracle = backslashEscapes ? worker.escapes : worker.plain;
    const known = run.baselines.get(task.context.id) as Fingerprint[];
    const options = { dialect: run.subject.dialect, backslashEscapes, ansiQuotes: false };
    run.out.push(await compare(oracle, known, task.context, task.set, task.value, options));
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
  subject: Subject,
  sets: readonly PayloadSet[],
  sessions = 4,
): Promise<Report> {
  const workers: Worker[] = [];
  for (let i = 0; i < sessions; i++) {
    workers.push({ plain: await subject.open(i, false), escapes: await subject.open(i, true) });
  }
  try {
    const first = workers[0] as Worker;
    const baselines = new Map<string, Fingerprint[]>();
    for (const context of subject.contexts) {
      const oracle = escapesIn(subject, context) ? first.escapes : first.plain;
      baselines.set(context.id, await baselineFingerprints(oracle, context));
    }
    const run: Run = {
      subject,
      queue: tasksFor(subject.contexts, sets).reverse(),
      baselines,
      out: [],
    };
    await Promise.all(workers.map((worker) => drain(worker, run)));
    return summarise(run.out);
  } finally {
    await Promise.all(workers.flatMap((w) => [w.plain.close(), w.escapes.close()]));
  }
}
