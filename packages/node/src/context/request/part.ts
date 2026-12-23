import {
  bodyValues,
  buildCandidates,
  type Candidate,
  credentialValues,
  MAX_CANDIDATES,
  type NormalizedRequest,
  normalizeRequest,
  pathSegments,
  sentValues,
  sniffText,
  type UserValue,
} from '@pengesa/core';
import { getRuntime } from '../../runtime/runtime.ts';
import { inflateBody } from '../capture/inflate.ts';
import { hiddenValues } from '../capture/repeated.ts';
import type { RequestContext, RequestPart } from '../context.ts';
import { isFull } from './full.ts';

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
function besides(context: RequestContext, { rawPath, headers }: NormalizedRequest): UserValue[] {
  // A job's path is its name, which the application chose.
  const segments = context.job === undefined ? pathSegments(rawPath) : [];
  const credentials = credentialValues(headers.get('authorization'));
  // A message has no type: it is read every way an untyped body is.
  const messages = context.messages?.flatMap((text) => bodyValues(text, '')) ?? [];
  // The segments last: a path can be made to give thousands, and what is past the cap is lost.
  return [...credentials, ...(context.inherited ?? []), ...messages, ...segments];
}

/** The texts of `sentValues`, which are looked for as they are. */
function undecoded(request: NormalizedRequest, url: string): Candidate[] {
  return sentValues(request, url).map(({ value, ...at }) => ({
    ...at,
    text: value,
    original: value,
  }));
}

/** The request alone: its head, the body captured so far, hidden header lines. */
export function requestPart(context: RequestContext, hidden: number): RequestPart {
  const { body, incoming } = context;
  const max = getRuntime()?.config.maxBodyBytes ?? body.bytes;
  const { request, plain, unread } = readBoth(context, max);
  const more = incoming && hidden > 0 ? hiddenValues(incoming) : [];
  const values = [...request.values, ...plain, ...more, ...besides(context, request)];
  const lost = unread || request.bodyTruncated || isFull(request);
  // Most of the cost of a request, and one that reaches no sink needs none:
  // a detector or a report asks for the request alone.
  let built: readonly Candidate[] | undefined;
  return {
    bytes: body.bytes,
    truncated: body.truncated,
    hidden,
    request,
    values,
    get candidates() {
      built ??= [...buildCandidates(values), ...undecoded(request, context.head.url)];
      return built;
    },
    get incomplete() {
      return lost || this.candidates.length >= MAX_CANDIDATES;
    },
    unread,
  };
}
