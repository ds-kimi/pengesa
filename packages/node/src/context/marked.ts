import { buildCandidates, type Candidate, type UserValue } from '@pengesa/core';
import type { RequestContext } from './context.ts';

/**
 * The forms of each value looked at apart from its request, computed once. A job that marks rows one
 * by one changes the marks before every query, and deriving every form of
 * a thousand values each time would cost more than the query.
 */
const forms = new WeakMap<UserValue, readonly Candidate[]>();

export function formsOf(value: UserValue): readonly Candidate[] {
  let found = forms.get(value);
  if (!found) {
    found = buildCandidates([value]);
    forms.set(value, found);
  }
  return found;
}

/**
 * The values marked by `untrusted()` and their forms, newest first: the
 * row a job is working on comes before the rows it already handled, and
 * these before what it was handed over.
 */
export function markedValues(context: RequestContext): {
  values: UserValue[];
  candidates: Candidate[];
} {
  const own = context.stored ? [...context.stored.values()].reverse() : [];
  const values = [...own, ...(context.markedBefore ?? [])];
  const candidates: Candidate[] = [];
  for (const value of values) for (const form of formsOf(value)) candidates.push(form);
  return { values, candidates };
}
