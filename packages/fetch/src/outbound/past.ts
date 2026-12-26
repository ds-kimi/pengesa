import {
  addBody,
  addValue,
  buildCandidates,
  type Candidate,
  createBudget,
  type Late,
  MAX_CANDIDATES,
  MAX_FIELDS,
  MAX_HEAD_FIELDS,
  monotonicNow,
  type NormalizedRequest,
  newPast,
  openClosed,
  type PastValues,
  pathSegments,
  type Standing,
  valuesIn,
} from '@pengesa/core';

/** The limits of the same second look on Node: time in all, and values, which hold where no clock runs. */
const TOTAL_MS = 50;
const MAX_VALUES = 300_000;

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

export function newCompared(request: NormalizedRequest): Compared {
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

/** True when some values may be in none of the candidates. */
function isOver({ request, candidates }: Compared): boolean {
  if (candidates.length >= MAX_CANDIDATES) return true;
  if (Math.max(request.query.length, request.cookies.length) >= MAX_HEAD_FIELDS) return true;
  return request.values.filter(({ source }) => source === 'body').length >= MAX_FIELDS;
}

/** Reads the request again without the limit on the number of values. */
function readAll(request: NormalizedRequest, late: Late): PastValues {
  const past = newPast();
  const limit = (count: number): boolean => {
    past.whole &&= count < MAX_VALUES && (count % 64 !== 0 || !late());
    return !past.whole;
  };
  for (const value of request.values) addValue(past, value.value, value, value.isKey);
  for (const body of [request.body, ...request.bodyOthers])
    if (body !== undefined && past.whole)
      addBody(past, body, request.contentType, request.bodyBytes, limit);
  openClosed(past, late);
  return past;
}

/**
 * Looks for `text` among all the values of a request with more of them than
 * are kept: a thousand numbers in front of an address must not hide it.
 * `whole` is false when some were not compared.
 */
export function lookPast<T>(
  compared: Compared,
  text: string,
  how: Standing,
  detect: (candidates: readonly Candidate[]) => T | undefined,
): { found?: T | undefined; whole: boolean } {
  if (!isOver(compared)) return { whole: true };
  if (compared.leftMs <= 0) return { whole: false };
  const start = monotonicNow();
  const late = createBudget(compared.leftMs);
  try {
    compared.past ??= readAll(compared.request, late);
    const held = valuesIn(compared.past, text, how, late);
    for (const value of held ?? []) {
      const found = detect(buildCandidates([value]));
      if (found) return { found, whole: true };
      if (late()) return { whole: false };
    }
    return { whole: held !== undefined && compared.past.whole };
  } finally {
    compared.leftMs -= monotonicNow() - start;
  }
}
