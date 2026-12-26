import {
  buildCandidates,
  type Candidate,
  type NormalizedRequest,
  type PastValues,
  pathSegments,
} from '@pengesa/core';

/** Time the second look at a large request may take in all, as on Node. */
const TOTAL_MS = 50;

/** What the outbound calls of one request are compared with, computed once. */
export interface Compared {
  readonly request: NormalizedRequest;
  readonly candidates: readonly Candidate[];
  /** Every value of a request that has more than are kept, once a call asked for them. */
  past?: PastValues;
  leftMs: number;
  /** Set once the request was reported for input that was not compared; the ruling holds for the next call. */
  untracked?: { ruleId: string; reason: string } | false;
}

function newCompared(request: NormalizedRequest): Compared {
  let built: readonly Candidate[] | undefined;
  return {
    request,
    // Most of the cost, and a call to a public host needs none of it.
    get candidates() {
      built ??= buildCandidates([...request.values, ...pathSegments(request.rawPath)]);
      return built;
    },
    leftMs: TOTAL_MS,
  };
}

const known = new WeakMap<NormalizedRequest, Compared>();

/** What the calls made for `request` are compared with. */
export function comparedOf(request: NormalizedRequest): Compared {
  const compared = known.get(request) ?? newCompared(request);
  known.set(request, compared);
  return compared;
}
