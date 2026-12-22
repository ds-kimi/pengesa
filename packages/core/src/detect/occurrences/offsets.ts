import { eachOffset } from './repeating.ts';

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

/** Up to this length, comparing a text again where it overlaps itself costs little. */
const SHORT = 64;

/** Start offsets of `text` in `haystack`, as far as the budget goes. */
export function offsetsOf(haystack: string, text: string, budget: Budget = newBudget()): number[] {
  const offsets: number[] = [];
  const keep = (offset: number) => {
    if (offsets.length >= OWN_OCCURRENCES && budget.left-- <= 0) return false;
    offsets.push(offset);
    return true;
  };
  let from = haystack.indexOf(text);
  while (from >= 0 && keep(from)) {
    const next = haystack.indexOf(text, from + 1);
    if (text.length > SHORT && next >= 0 && next < from + text.length) {
      eachOffset(haystack, text, next, keep);
      break;
    }
    from = next;
  }
  return offsets;
}
