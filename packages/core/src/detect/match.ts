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

/** Occurrences of one text looked at per sink argument; more are not examined. */
const MAX_OCCURRENCES = 32;

/** Start offsets of `text` in `haystack`, up to a fixed number. */
export function offsetsOf(haystack: string, text: string): number[] {
  const offsets: number[] = [];
  let from = haystack.indexOf(text);
  while (from >= 0 && offsets.length < MAX_OCCURRENCES) {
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
  for (const candidate of candidates) {
    if (isInert(candidate.text) || !argument.includes(candidate.text)) continue;
    const reason = check(candidate.text, offsetsOf(argument, candidate.text));
    if (reason) return { reason, candidate };
  }
  return undefined;
}
