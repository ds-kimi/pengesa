import {
  buildCandidates,
  type Candidate,
  type NormalizedRequest,
  normalizeRequest,
  pathSegments,
} from '@pengesa/core';
import type { RequestContext } from './context.ts';

type Cache = NonNullable<RequestContext['cache']>;

/** Normalises the head with the body captured so far; cached until more arrives. */
function refresh(context: RequestContext): Cache {
  const { body, head } = context;
  const cached = context.cache;
  if (cached && cached.bytes === body.bytes) return cached;
  const request = normalizeRequest({
    ...head,
    body: body.bytes ? Buffer.concat(body.chunks) : undefined,
    bodyTruncated: body.truncated,
  });
  const values = [...request.values, ...pathSegments(request.rawPath)];
  context.cache = { bytes: body.bytes, request, candidates: buildCandidates(values) };
  return context.cache;
}

/** The request of a context, normalised. */
export function requestOf(context: RequestContext): NormalizedRequest {
  return refresh(context).request;
}

/** Every form of every request value a sink should look for. */
export function candidatesOf(context: RequestContext): readonly Candidate[] {
  return refresh(context).candidates;
}
