import {
  type Candidate,
  createBudget,
  type Late,
  monotonicNow,
  type PastValues,
  type Standing,
  valuesIn,
} from '@pengesa/core';
import { refresh } from '../cache.ts';
import type { PastRead, RequestContext } from '../context.ts';
import { formsOf } from '../marked.ts';
import { readPast } from './read.ts';

/**
 * Time a request over the limits may take in all, to read it, and for each
 * call after the first. That one may use what the reading left: it is often
 * the only one, and the first in a new process is several times slower.
 */
const TOTAL_MS = 50;
const READ_MS = 45;
const CALL_MS = 4;
/** Values given to a detector at once. Two that only matter together are missed when it takes more. */
const SLICE = 200;
/** Values between two looks at the clock: the forms of one of 8 kB take a tenth of a millisecond. */
const EACH = 4;

/** The argument of a call, and how a value of the request would stand in it. */
export interface Argument {
  text: string;
  how: Standing;
}

/** Whether a call was compared with every value, with the ones kept, or until time was up. */
export type Looked = 'all' | 'kept' | 'some';

type Detect<T> = (candidates: readonly Candidate[]) => T | undefined;

/** Runs `work` with what is left of the time, at most `ms`, and takes off what it took. */
function timed<T>(past: PastRead, ms: number, work: (late: Late) => T): T {
  const start = monotonicNow();
  try {
    return work(createBudget(Math.min(ms, past.leftMs)));
  } finally {
    past.leftMs -= monotonicNow() - start;
  }
}

/** Gives `detect` the forms of the values that `argument` may hold, some at a time. */
function lookIn<T>(values: PastValues, argument: Argument, detect: Detect<T>, late: Late) {
  const held = valuesIn(values, argument.text, argument.how, late);
  let forms: Candidate[] = [];
  let whole = held !== undefined;
  for (let i = 0; held && whole && i < held.length; i++) {
    for (const form of formsOf(held[i] as (typeof held)[number])) forms.push(form);
    if (i % EACH === EACH - 1 && late()) whole = i === held.length - 1;
    if (whole && i % SLICE !== SLICE - 1 && i < held.length - 1) continue;
    const found = detect(forms);
    if (found) return { found, whole };
    forms = [];
  }
  return { found: undefined, whole };
}

/** True for a request with more values than are kept. */
export function isOver(context: RequestContext): boolean {
  return (context.inheritedPart ?? refresh(context).base).over;
}

/**
 * Looks for the values of a request in one call: first among those kept, then
 * for a request over the limits among all of them. The second takes time that
 * a client can ask for, so it is bounded, and `looked` says how far it went.
 * A call without an `argument` is compared with the values kept only.
 */
export function compare<T>(
  context: RequestContext,
  argument: Argument | undefined,
  detect: Detect<T>,
): { found: T | undefined; looked: Looked } {
  const { base, candidates } = refresh(context);
  const found = detect(candidates);
  const part = context.inheritedPart ?? base;
  if (found || !part.over) return { found, looked: 'all' };
  if (!argument) return { found, looked: 'kept' };
  part.past ??= { leftMs: TOTAL_MS };
  const { past } = part;
  if (past.leftMs <= 0) return { found, looked: 'some' };
  const ms = past.values ? CALL_MS : TOTAL_MS;
  past.values ??= timed(past, READ_MS, (late) => readPast(context, part, late));
  const { values } = past;
  const last = timed(past, ms, (late) => lookIn(values, argument, detect, late));
  return { found: last.found, looked: last.whole && values.whole ? 'all' : 'some' };
}
