import {
  buildCandidates,
  type Candidate,
  MAX_CANDIDATES,
  MAX_FIELDS,
  type NormalizedRequest,
  normalizeRequest,
  pathSegments,
} from '@pengesa/core';
import { getRuntime } from '../runtime/runtime.ts';
import type { RequestContext } from './context.ts';
import { inflateBody } from './inflate.ts';

type Cache = NonNullable<RequestContext['cache']>;

/** Normalises the head with the body captured so far; cached until more arrives. */
function refresh(context: RequestContext): Cache {
  const { body, head } = context;
  const cached = context.cache;
  if (cached && cached.bytes === body.bytes) return cached;
  const max = getRuntime()?.config.maxBodyBytes ?? body.bytes;
  // A context started at dispatch holds Node's own header object.
  const encoding = (head.headers as Record<string, unknown> | undefined)?.['content-encoding'];
  const read = body.bytes ? inflateBody(Buffer.concat(body.chunks), encoding, max) : undefined;
  const unread = body.bytes > 0 && read === undefined;
  const request = normalizeRequest({ ...head, body: read, bodyTruncated: body.truncated });
  const values = [...request.values, ...pathSegments(request.rawPath)];
  const candidates = buildCandidates(values);
  // Each source stops at MAX_FIELDS values, so a request with that many may
  // have lost some. It is a sign, not a count: the cost of being wrong is
  // one report.
  const incomplete =
    unread ||
    body.truncated ||
    request.values.length >= MAX_FIELDS ||
    candidates.length >= MAX_CANDIDATES;
  context.cache = { bytes: body.bytes, request, candidates, incomplete };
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

/** True when the request holds input that no sink check can see. */
export function isIncomplete(context: RequestContext): boolean {
  return refresh(context).incomplete;
}
