import type { Detector, DetectorCase } from '@pengesa/core';
import type { Loaded } from './load/load.ts';
import type { BuiltIn } from './run/builtin.ts';
import { attackProblems, distinct, normalProblems, refusedWithout } from './run/cases.ts';
import { dialectHint } from './run/dialect.ts';
import type { Recorded } from './run/moves/traffic.ts';
import { play } from './run/play.ts';
import type { Result, TrafficHit } from './types.ts';

/** What the detectors are proved against. */
export interface Against {
  builtIn: BuiltIn;
  traffic: Recorded | undefined;
}

/** The recorded requests it would report. One the recording calls an attack is as it should be. */
function trafficHits(detector: Detector, traffic: Recorded | undefined): TrafficHit[] {
  if (!traffic) return [];
  return play([detector], traffic.moves).hits.flatMap(({ at, reason }) => {
    const entry = traffic.cases[at];
    if (!entry || entry.label === 'attack') return [];
    return [{ request: entry.id, ...(entry.label && { label: entry.label }), reason }];
  });
}

/** One detector after its own cases were run, before it is compared with the rest. */
interface Tried {
  one: Loaded;
  attacks: DetectorCase[];
  result: Result;
}

/** Runs the cases of one detector on it alone. It is rejected when one goes wrong or they are too few. */
function tryCases(one: Loaded): Tried {
  const { id, file, wired, detector, cases, problems } = one;
  const result: Result = {
    ...{ id, file, wired, verdict: 'rejected', reasons: problems },
    ...{ attacks: 0, onlyHere: 0, normal: 0, traffic: [] },
  };
  if (problems.length || !detector || !cases) return { one, attacks: [], result };
  const attacks = distinct(cases.attacks);
  const normal = normalProblems(detector, distinct(cases.normal));
  const reasons = [...attackProblems(detector, attacks), ...normal.problems];
  if (reasons.length) reasons.push(...dialectHint(detector.on, [...attacks, ...cases.normal]));
  const counted = { attacks: attacks.length, normal: normal.count, reasons };
  return { one, attacks, result: { ...result, ...counted } };
}

/** Redundant when no attack gets through without it, else proved. */
async function compare(tried: Tried, others: Detector[], against: Against): Promise<Result> {
  const { one, attacks, result } = tried;
  if (result.reasons.length || !one.detector) return result;
  const refused = await refusedWithout(one.detector, others, attacks, against.builtIn);
  const onlyHere = refused.filter((by) => by === undefined).length;
  if (onlyHere) {
    const traffic = trafficHits(one.detector, against.traffic);
    return { ...result, onlyHere, verdict: 'proved', traffic };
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
