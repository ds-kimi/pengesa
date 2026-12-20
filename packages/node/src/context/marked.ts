import { buildCandidates, type Candidate, type UserValue } from '@pengesa/core';
import type { RequestContext } from './context.ts';

/**
 * The forms of each marked value, computed once. A job that marks rows one
 * by one changes the marks before every query, and deriving every form of
 * a thousand values each time would cost more than the query.
 */
const forms = new WeakMap<UserValue, readonly Candidate[]>();

function formsOf(value: UserValue): readonly Candidate[] {
  let found = forms.get(value);
  if (!found) {
    found = buildCandidates([value]);
    forms.set(value, found);
  }
  return found;
}

/**
 * The values marked by `untrusted()` and their forms, newest first: the
 * row a job is working on comes before the rows it already handled.
 */
export function markedValues(context: RequestContext): {
  values: UserValue[];
  candidates: Candidate[];
} {
  const values = context.stored ? [...context.stored.values()].reverse() : [];
  const candidates: Candidate[] = [];
  for (const value of values) for (const form of formsOf(value)) candidates.push(form);
  return { values, candidates };
}
