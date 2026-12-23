import { type Finder, finderOf } from './finder.ts';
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

export interface Search {
  /** Finds texts in the haystack; made for the call when many are looked for. */
  find: Finder;
  /** Where to look next after an occurrence, when the ones in between cannot matter. */
  after?(offset: number): number;
}

/** Start offsets of `text` in `haystack`, as far as the budget goes. */
export function offsetsOf(
  haystack: string,
  text: string,
  budget: Budget = newBudget(),
  { find, after }: Search = { find: finderOf(haystack) },
): number[] {
  const offsets: number[] = [];
  /** Where to go on after `offset`; -1 when nothing more is looked at. */
  const keep = (offset: number) => {
    if (offsets.length >= OWN_OCCURRENCES && budget.left-- <= 0) return -1;
    offsets.push(offset);
    return Math.max(after?.(offset) ?? 0, offset + 1);
  };
  let from = find(text);
  while (from >= 0) {
    let resume = keep(from);
    const next = resume < 0 ? -1 : find(text, resume);
    if (text.length > SHORT && next >= 0 && next < from + text.length) {
      eachOffset(haystack, text, next, (offset) => {
        resume = keep(offset);
        return resume === offset + 1;
      });
      // Past the end of the last occurrence there is none.
      from = resume < 0 ? -1 : find(text, resume);
    } else from = next;
  }
  return offsets;
}
