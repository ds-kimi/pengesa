import {
  buildCandidates,
  type Candidate,
  MAX_CANDIDATES,
  MAX_FIELDS,
  type NormalizedRequest,
  normalizeRequest,
  pathSegments,
  sniffText,
} from '@pengesa/core';
import { getRuntime } from '../runtime/runtime.ts';
import { inflateBody } from './capture/inflate.ts';
import { hiddenLines, hiddenValues } from './capture/repeated.ts';
import type { RequestContext } from './context.ts';

type Cache = NonNullable<RequestContext['cache']>;

/**
 * The request with its body read both ways when it says it is encoded.
 * `inflated` is what a body parser that honours `Content-Encoding` hands
 * the application; `plain` is what reaches a handler that reads the bytes
 * itself, as `request.json()` does. A client picks the header, so neither
 * reading can be skipped. `unread` is true when the body is neither.
 */
function readBoth(context: RequestContext, max: number) {
  const { body, head } = context;
  const raw = body.bytes ? Buffer.concat(body.chunks) : undefined;
  // A context started at dispatch holds Node's own header object.
  const encoding = (head.headers as Record<string, unknown> | undefined)?.['content-encoding'];
  const read = raw && inflateBody(raw, encoding, max);
  const inflated = normalizeRequest({ ...head, body: read, bodyTruncated: body.truncated });
  if (!raw || read === raw) return { request: inflated, plain: [], unread: false };
  const asSent = normalizeRequest({ ...head, body: raw });
  const plain = asSent.values.filter((value) => value.source === 'body');
  // Bytes that are not text were not what the handler parsed either.
  return { request: inflated, plain, unread: read === undefined && sniffText(raw) === undefined };
}

/** Normalises the head with the body captured so far; cached until more arrives. */
function refresh(context: RequestContext): Cache {
  const { body, incoming } = context;
  const cached = context.cache;
  const hidden = incoming ? hiddenLines(incoming) : 0;
  if (cached && cached.bytes === body.bytes && cached.hidden === hidden) return cached;
  const max = getRuntime()?.config.maxBodyBytes ?? body.bytes;
  const { request, plain, unread } = readBoth(context, max);
  const more = incoming && hidden > 0 ? hiddenValues(incoming) : [];
  const values = [...request.values, ...plain, ...more, ...pathSegments(request.rawPath)];
  const candidates = buildCandidates(values);
  // Each source stops at MAX_FIELDS values, so a request with that many may
  // have lost some. It is a sign, not a count: the cost of being wrong is
  // one report.
  const incomplete =
    unread ||
    request.bodyTruncated ||
    request.values.length >= MAX_FIELDS ||
    candidates.length >= MAX_CANDIDATES;
  context.cache = { bytes: body.bytes, hidden, request, candidates, incomplete };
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
