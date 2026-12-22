import {
  bodyValues,
  buildCandidates,
  MAX_CANDIDATES,
  MAX_FIELDS,
  normalizeRequest,
  pathSegments,
  sniffText,
  type UserValue,
} from '@pengesa/core';
import { getRuntime } from '../runtime/runtime.ts';
import { inflateBody } from './capture/inflate.ts';
import { hiddenLines, hiddenValues } from './capture/repeated.ts';
import type { RequestContext, RequestPart } from './context.ts';
import { markedValues } from './marked.ts';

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
  const asSent = normalizeRequest({ ...head, body: raw, bodyTruncated: body.truncated });
  // Not what the header says it is, so a handler that ignores the header is
  // the only one that reads it. Detectors look at `request.body`: it is this one.
  if (read === undefined && sniffText(raw) !== undefined)
    return { request: asSent, plain: [], unread: false };
  const plain = asSent.values.filter((value) => value.source === 'body');
  // Bytes that are not text were not what the handler parsed either.
  return { request: inflated, plain, unread: read === undefined };
}

/** The values that are in neither the head nor the body of the request. */
function besides(context: RequestContext, rawPath: string): UserValue[] {
  // A job's path is its name, which the application chose.
  const segments = context.job === undefined ? pathSegments(rawPath) : [];
  // A message has no type: it is read every way an untyped body is.
  const messages = context.messages?.flatMap((text) => bodyValues(text, '')) ?? [];
  return [...segments, ...(context.inherited ?? []), ...messages];
}

/** The request alone: its head, the body captured so far, hidden header lines. */
function requestPart(context: RequestContext, hidden: number): RequestPart {
  const { body, incoming } = context;
  const max = getRuntime()?.config.maxBodyBytes ?? body.bytes;
  const { request, plain, unread } = readBoth(context, max);
  const more = incoming && hidden > 0 ? hiddenValues(incoming) : [];
  const values = [...request.values, ...plain, ...more, ...besides(context, request.rawPath)];
  const candidates = buildCandidates(values);
  // Each source stops at MAX_FIELDS values, so a request with that many may
  // have lost some. It is a sign, not a count: the cost of being wrong is
  // one report.
  const incomplete =
    unread ||
    request.bodyTruncated ||
    request.values.length >= MAX_FIELDS ||
    candidates.length >= MAX_CANDIDATES;
  return {
    bytes: body.bytes,
    truncated: body.truncated,
    hidden,
    request,
    values,
    candidates,
    incomplete,
    unread,
  };
}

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
  context.cache = {
    base,
    stored: version,
    request: base.request,
    values: marked.values.length ? [...base.values, ...marked.values] : base.values,
    candidates: marked.values.length ? [...base.candidates, ...marked.candidates] : base.candidates,
    incomplete: base.incomplete || Boolean(context.storedFull),
  };
  return context.cache;
}
