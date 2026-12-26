import type { Candidate } from '@pengesa/core';
import { hiddenLines } from './capture/repeated.ts';
import type { RequestContext, RequestPart } from './context.ts';
import { markedValues } from './marked.ts';
import { clocked, isTooSoon } from './request/growing.ts';
import { requestPart } from './request/part.ts';

type Cache = NonNullable<RequestContext['cache']>;

/** The request itself, read again when more of it is there. */
function baseOf(context: RequestContext, hidden: number): RequestPart {
  const { body } = context;
  const known = context.cache?.base;
  const { bytes, truncated } = known ?? {};
  if (known && bytes === body.bytes && truncated === body.truncated && known.hidden === hidden)
    return known;
  const waits = known !== undefined && isTooSoon(body, known);
  // A job reads no body, and keeps what it was told of its request.
  if (body.arriving !== undefined) context.behind = waits;
  if (known && waits) return known;
  const base = clocked(body, () => requestPart(context, hidden));
  // One time for every reading of a body that arrives. Whole, it is compared anew.
  if (body.arriving && known?.past) base.past = { leftMs: known.past.leftMs };
  return base;
}

/**
 * Normalises the head with the body captured so far, and adds the values
 * marked by `untrusted()`. Each part is cached until it changes, so a job
 * that marks rows one by one does not read the request again.
 */
export function refresh(context: RequestContext): Cache {
  const { incoming } = context;
  const cached = context.cache;
  const hidden = incoming ? hiddenLines(incoming) : 0;
  const version = context.storedVersion ?? 0;
  const base = baseOf(context, hidden);
  if (cached?.base === base && cached.stored === version) return cached;
  const marked = markedValues(context);
  const full = Boolean(context.storedFull);
  let all: readonly Candidate[] | undefined;
  context.cache = {
    base,
    stored: version,
    request: base.request,
    values: marked.values.length ? [...base.values, ...marked.values] : base.values,
    get candidates() {
      all ??= clocked(context.body, () =>
        marked.values.length ? [...base.candidates, ...marked.candidates] : base.candidates,
      );
      return all;
    },
    get incomplete() {
      // A job knows of its request only what was read of it.
      return full || base.incomplete || context.inheritedPart?.incomplete === true;
    },
  };
  return context.cache;
}
