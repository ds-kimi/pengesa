import type { Candidate } from './candidates.ts';
import { finderOf } from './occurrences/finder.ts';
import { newBudget, offsetsOf } from './occurrences/offsets.ts';

/** A request value found at a sink, and why it is an attack there. */
export interface SinkMatch {
  reason: string;
  candidate: Candidate;
}

const HARMLESS = /^[A-Za-z0-9_]+$/;

/**
 * The values of one character that change a query by themselves: a backslash,
 * which has no business there, a `#`, which starts a MySQL comment, and NUL,
 * where SQLite stops reading.
 */
export const ALONE: RegExp = /^[\\#\0]$/;

/**
 * True for a value that cannot matter at any sink: one character, which
 * would match every delimiter the developer wrote, or a run of letters,
 * digits and underscores, which is one word wherever it lands.
 */
export function isInert(text: string): boolean {
  return text.length < 2 || HARMLESS.test(text);
}

/**
 * The first candidate for which `check` gives a reason. `check` is only
 * called for candidates that could matter and that `argument` holds.
 */
export function firstMatch(
  argument: string,
  candidates: readonly Candidate[],
  check: (text: string, offsets: number[]) => string | undefined,
): SinkMatch | undefined {
  const budget = newBudget();
  const find = finderOf(argument);
  for (const candidate of candidates) {
    if (isInert(candidate.text) || find(candidate.text) < 0) continue;
    const reason = check(candidate.text, offsetsOf(argument, candidate.text, budget, { find }));
    if (reason) return { reason, candidate };
  }
  return undefined;
}
