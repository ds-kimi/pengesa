import type { Detector, DetectorCase, DetectorCases } from '@pengesa/core';
import type { Loaded } from './load/load.ts';
import type { BuiltIn } from './run/builtin.ts';
import { distinct, wrongAgain } from './run/cases/again.ts';
import { attackProblems, normalProblems, refusedWithout } from './run/cases/cases.ts';
import { dialectHint } from './run/cases/dialect.ts';
import type { Recorded } from './run/moves/traffic.ts';
import { play } from './run/play.ts';
import type { Result, TrafficHit } from './types.ts';

/** What the detectors are proved against. */
export interface Against {
  builtIn: BuiltIn;
  traffic: Recorded | undefined;
}

/**
 * The recorded requests it would report, and its first error on one. One the
 * recording calls an attack is as it should be.
 */
function onTraffic(
  detector: Detector,
  recorded: Recorded | undefined,
): Pick<Result, 'traffic' | 'trafficError'> {
  if (!recorded) return { traffic: [] };
  const { hits, error } = play([detector], recorded.moves);
  const traffic = hits.flatMap(({ at, reason }): TrafficHit[] => {
    const entry = recorded.cases[at];
    if (!entry || entry.label === 'attack') return [];
    return [{ request: entry.id, ...(entry.label && { label: entry.label }), reason }];
  });
  return { traffic, ...(error !== undefined && { trafficError: error }) };
}

/** One detector after its own cases were run, before it is compared with the rest. */
interface Tried {
  one: Loaded;
  attacks: DetectorCase[];
  result: Result;
}

/** What the cases of `detector` say about it, when it is tried alone. */
function outcome(detector: Detector, cases: DetectorCases) {
  const attacks = distinct(detector, cases.attacks);
  const usual = distinct(detector, cases.normal);
  const normal = normalProblems(detector, usual);
  const caught = attackProblems(detector, attacks);
  const reasons = [...caught.problems, ...normal.problems];
  if (reasons.length) reasons.push(...dialectHint(detector.on, [...attacks, ...cases.normal]));
  else reasons.push(...wrongAgain(detector, attacks, usual));
  return { attacks, unsure: caught.unsure, normal: normal.count, reasons };
}

/** Runs the cases of one detector on it alone. It is rejected when one goes wrong or they are too few. */
function tryCases(one: Loaded): Tried {
  const { id, file, wired, detector, cases, problems } = one;
  const result: Result = {
    ...{ id, file, wired, verdict: 'rejected', reasons: problems },
    ...{ attacks: 0, unsure: 0, onlyHere: 0, normal: 0, traffic: [] },
  };
  if (problems.length || !detector || !cases) return { one, attacks: [], result };
  try {
    const { attacks, ...found } = outcome(detector, cases);
    return { one, attacks, result: { ...result, ...found, attacks: attacks.length } };
  } catch (error) {
    // A body that JSON cannot write. The other detectors are still to be tried.
    const reasons = [`a case cannot be played: ${error instanceof Error ? error.message : error}`];
    return { one, attacks: [], result: { ...result, reasons } };
  }
}

/** Redundant when no attack gets through without it, else proved. */
async function compare(tried: Tried, others: Detector[], against: Against): Promise<Result> {
  const { one, attacks, result } = tried;
  if (result.reasons.length || !one.detector) return result;
  const refused = await refusedWithout(one.detector, others, attacks, against.builtIn);
  const onlyHere = refused.filter((by) => by === undefined).length;
  if (onlyHere) {
    const seen = onTraffic(one.detector, against.traffic);
    return { ...result, ...seen, onlyHere, verdict: 'proved' };
  }
  const by = [...new Set(refused)].join(', ');
  const reasons = [`every attack is refused without it: ${by}`];
  return { ...result, verdict: 'redundant', reasons };
}

/**
 * Tries the detectors `isChosen` names. Each is compared with the others in
 * use that do right by their own cases: a broken one that stops everything
 * must not make the good ones look useless.
 */
export async function prove(
  all: readonly Loaded[],
  isChosen: (one: Loaded) => boolean,
  against: Against,
): Promise<Result[]> {
  const tried = all.map(tryCases);
  const results: Result[] = [];
  for (const each of tried.filter(({ one }) => isChosen(one))) {
    const others = tried.flatMap(({ one, result }) =>
      one.detector && one.wired && !result.reasons.length && one.file !== each.one.file
        ? [one.detector]
        : [],
    );
    results.push(await compare(each, others, against));
  }
  return results;
}
