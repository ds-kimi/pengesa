import type { Candidate, NormalizedRequest, UserValue } from '@pengesa/core';
import { refresh } from './cache.ts';
import type { RequestContext } from './context.ts';

/** The request of a context, normalised. */
export function requestOf(context: RequestContext): NormalizedRequest {
  return refresh(context).request;
}

/**
 * Every value of the request, with its name, and the values handed to
 * `untrusted()`. The checks that compare by name (NoSQL) read these.
 */
export function valuesOf(context: RequestContext): readonly UserValue[] {
  return refresh(context).values;
}

/** Every form of every request value a sink should look for. */
export function candidatesOf(context: RequestContext): readonly Candidate[] {
  return refresh(context).candidates;
}

/** True when the request holds input that no sink check can read, whatever the time. */
export function isIncomplete(context: RequestContext): boolean {
  return refresh(context).incomplete || context.behind === true;
}
