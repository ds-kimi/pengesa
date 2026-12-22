import { type Detector, type DetectorCase, stepsOf } from '@pengesa/core';
import { type BuiltIn, refusedBy } from './builtin.ts';
import { movesOf } from './moves/moves.ts';
import { play } from './play.ts';

export const MIN_ATTACKS = 2;
export const MIN_NORMAL = 5;

/** The cases that say something of their own: two with the same steps are one. */
export function distinct(list: readonly DetectorCase[]): DetectorCase[] {
  const seen = new Map<string, DetectorCase>();
  for (const entry of list) {
    const steps = stepsOf(entry).map((step) => ({ ...step, name: undefined }));
    const key = JSON.stringify(steps, (_, value) =>
      typeof value === 'bigint' ? `${value}n` : value,
    );
    if (!seen.has(key)) seen.set(key, entry);
  }
  return [...seen.values()];
}

/** Why the attacks do not prove `detector`: too few, or one it does not find. */
export function attackProblems(detector: Detector, attacks: readonly DetectorCase[]): string[] {
  const few =
    attacks.length < MIN_ATTACKS
      ? [`${attacks.length} attack case${attacks.length === 1 ? '' : 's'}, ${MIN_ATTACKS} needed`]
      : [];
  const missed = attacks.flatMap((entry) => {
    const { hits, error, asked } = play([detector], movesOf(detector.on, stepsOf(entry)));
    if (error) return [`attack "${entry.name}": ${error}`];
    if (hits.length) return [];
    const why = asked ? '' : ': its routes do not match';
    return [`attack "${entry.name}" is not caught${why}`];
  });
  return [...few, ...missed];
}

/**
 * Why the normal cases do not prove `detector`: one it stops, or too few.
 * One on a route it does not watch would pass whatever the check does, so
 * it is run and not counted.
 */
export function normalProblems(
  detector: Detector,
  normal: readonly DetectorCase[],
): { problems: string[]; count: number } {
  let count = 0;
  const problems = normal.flatMap((entry) => {
    const { hits, error, asked } = play([detector], movesOf(detector.on, stepsOf(entry)));
    if (asked) count++;
    if (error) return [`normal case "${entry.name}": ${error}`];
    return hits[0] ? [`normal case "${entry.name}" is caught: ${hits[0].reason}`] : [];
  });
  const aside = normal.length - count;
  const others = aside ? ` (${aside} more on routes it does not watch)` : '';
  if (count < MIN_NORMAL)
    problems.push(`${count} normal case${count === 1 ? '' : 's'}, ${MIN_NORMAL} needed${others}`);
  return { problems, count };
}

/**
 * What else refuses each attack with `detector` taken away: a built-in
 * rule, then another detector of the app; undefined when it gets through.
 */
export async function refusedWithout(
  detector: Detector,
  others: readonly Detector[],
  attacks: readonly DetectorCase[],
  builtIn: BuiltIn,
): Promise<Array<string | undefined>> {
  const found: Array<string | undefined> = [];
  for (const entry of attacks) {
    const moves = movesOf(detector.on, stepsOf(entry));
    const other = () => play(others, moves).hits.find(({ unsure }) => !unsure)?.id;
    found.push((await refusedBy(moves, builtIn)) ?? other());
  }
  return found;
}
