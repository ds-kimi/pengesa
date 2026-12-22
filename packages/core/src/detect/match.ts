import type { Candidate } from './candidates.ts';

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

/** Occurrences of one text always looked at in a sink argument. */
const OWN_OCCURRENCES = 32;
/**
 * Occurrences looked at beyond those, for all texts of one argument together.
 * A client can send a value many times to fill the places where it is
 * harmless (`'v' 'v' ...`) before the one where it is not; the total is
 * bounded because thousands of texts can each occur everywhere in it.
 */
const SHARED_OCCURRENCES = 50_000;

/** What is left of the occurrences the texts of one argument share. */
export interface Budget {
  left: number;
}

export function newBudget(): Budget {
  return { left: SHARED_OCCURRENCES };
}

/** Start offsets of `text` in `haystack`, as far as the budget goes. */
export function offsetsOf(haystack: string, text: string, budget: Budget = newBudget()): number[] {
  const offsets: number[] = [];
  let from = haystack.indexOf(text);
  while (from >= 0 && (offsets.length < OWN_OCCURRENCES || budget.left-- > 0)) {
    offsets.push(from);
    from = haystack.indexOf(text, from + 1);
  }
  return offsets;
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
