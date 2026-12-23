import type { Candidate } from '@pengesa/core';
import { hiddenLines } from './capture/repeated.ts';
import type { RequestContext } from './context.ts';
import { markedValues } from './marked.ts';
import { requestPart } from './request/part.ts';

type Cache = NonNullable<RequestContext['cache']>;

/**
 * Normalises the head with the body captured so far, and adds the values
 * marked by `untrusted()`. Each part is cached until it changes, so a job
 * that marks rows one by one does not read the request again.
 */
export function refresh(context: RequestContext): Cache {
  const { body, incoming } = context;
  const cached = context.cache;
  const hidden = incoming ? hiddenLines(incoming) : 0;
  const version = context.storedVersion ?? 0;
  const same =
    cached?.base.bytes === body.bytes &&
    cached.base.truncated === body.truncated &&
    cached.base.hidden === hidden;
  if (same && cached.stored === version) return cached;
  const base = same ? cached.base : requestPart(context, hidden);
  const marked = markedValues(context);
  const full = Boolean(context.storedFull);
  let all: readonly Candidate[] | undefined;
  context.cache = {
    base,
    stored: version,
    request: base.request,
    values: marked.values.length ? [...base.values, ...marked.values] : base.values,
    get candidates() {
      all ??= marked.values.length ? [...base.candidates, ...marked.candidates] : base.candidates;
      return all;
    },
    get incomplete() {
      // A job knows of its request only what was read of it.
      return full || base.incomplete || context.inheritedPart?.incomplete === true;
    },
  };
  return context.cache;
}
