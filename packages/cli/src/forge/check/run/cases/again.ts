import { inspect } from 'node:util';
import { type Detector, type DetectorCase, stepsOf } from '@pengesa/core';
import { ANOTHER, movesOf } from '../moves/moves.ts';
import { play } from '../play.ts';

// `inspect` and not JSON, which writes `/a/` as `{}` and `NaN` as `null`.
const WHOLE = { depth: null, maxArrayLength: null, maxStringLength: null, sorted: true };

/** The cases that say something of their own: two that send and call the same are one. */
export function distinct(detector: Detector, list: readonly DetectorCase[]): DetectorCase[] {
  const seen = new Map<string, DetectorCase>();
  for (const entry of list) {
    const key = inspect(movesOf(detector.on, stepsOf(entry)), WHOLE);
    if (!seen.has(key)) seen.set(key, entry);
  }
  return [...seen.values()];
}

/**
 * The cases that go wrong when all of them are played again, in the other
 * order and by another client. An application has many clients and runs for
 * months: a check that knows the first one, or counts outside `memory`,
 * proves nothing.
 */
export function wrongAgain(
  detector: Detector,
  attacks: readonly DetectorCase[],
  normal: readonly DetectorCase[],
): string[] {
  const isCaught = (entry: DetectorCase) =>
    play([detector], movesOf(detector.on, stepsOf(entry), ANOTHER)).hits.length > 0;
  const wrong = [
    ...attacks.toReversed().filter((entry) => !isCaught(entry)),
    ...normal.toReversed().filter(isCaught),
  ];
  return wrong.map(
    ({ name }) =>
      `"${name}" goes wrong when the cases are played again, by another client: only \`memory\` may remember, and a case that needs an address or a browser names it`,
  );
}
