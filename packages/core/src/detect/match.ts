import type { Candidate } from './candidates.ts';
import { newBudget, offsetsOf } from './occurrences/offsets.ts';

/** A request value found at a sink, and why it is an attack there. */
export interface SinkMatch {
  reason: string;
  candidate: Candidate;
}

const HARMLESS = /^[A-Za-z0-9_]+$/;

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
  for (const candidate of candidates) {
    if (isInert(candidate.text) || !argument.includes(candidate.text)) continue;
    const reason = check(candidate.text, offsetsOf(argument, candidate.text, budget));
    if (reason) return { reason, candidate };
  }
  return undefined;
}
