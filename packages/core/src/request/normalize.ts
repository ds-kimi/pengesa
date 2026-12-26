import {
  append,
  bodyValues,
  charsetForms,
  charsetsOf,
  decodeBody,
  graphqlValues,
  isCrowded,
  isGraphqlField,
  isTextual,
  keepsAscii,
  nameParts,
  parseUrlEncoded,
  sniffText,
} from './body/index.ts';
import { MAX_HEAD_FIELDS, type UserValue } from './body/types.ts';
import { collectHeaders, parseCookies, splitTarget } from './headers.ts';
import { headerParts } from './parts/host.ts';
import { canonicalPath } from './paths.ts';
import type { NormalizedRequest, RequestLike } from './types.ts';

/** Headers whose value is a credential; never treated as matching input. */
const SKIP_HEADERS = new Set(['cookie', 'authorization', 'proxy-authorization']);

/**
 * The body as text, and whether it is text that could not be read. A type
 * that is not textual is only a claim: `request.json()` and a hand-written
 * `JSON.parse` do not look at it, so bytes that are text are read as text.
 * A textual type with a charset nothing here decodes leaves the body unread.
 */
function readBody(
  req: RequestLike,
  contentType: string,
): { text?: string | undefined; others?: string[]; unread: boolean } {
  const { body } = req;
  if (body === undefined) return { unread: false };
  if (typeof body === 'string')
    return body === '' ? { unread: false } : { text: body, unread: isCrowded(contentType) };
  if (!body.length) return { unread: false };
  const charsets = charsetsOf(contentType);
  // A parser told to take every type still decodes the charset it is given. An
  // upload sent as `image/png; charset=binary` is no text all the same.
  const isText = isTextual(contentType) || !charsets.every(keepsAscii);
  const text = isText ? decodeBody(body, contentType) : sniffText(body);
  if (!isText && text === undefined) return { unread: false };
  return {
    text,
    others: charsetForms(body, charsets).filter((form) => form !== text),
    unread: text === undefined || isCrowded(contentType),
  };
}

/** Every client-controlled value of a request, in a fixed order. */
export function collectValues(req: Omit<NormalizedRequest, 'values'>): UserValue[] {
  const out: UserValue[] = [{ source: 'path', key: '', value: req.rawPath }];
  for (const [key, value] of req.query) {
    for (const name of nameParts(key)) out.push({ source: 'query', key, value: name, isKey: true });
    out.push({ source: 'query', key, value });
    // GraphQL over GET carries the document in `?query=`.
    if (isGraphqlField(key, value)) append(out, graphqlValues(value, 'query', MAX_HEAD_FIELDS));
  }
  for (const [key, value] of req.headers) {
    if (SKIP_HEADERS.has(key)) continue;
    out.push({ source: 'header', key, value });
    for (const part of headerParts(key, value)) out.push({ source: 'header', key, value: part });
  }
  for (const [key, value] of req.cookies) out.push({ source: 'cookie', key, value });
  for (const [key, value] of Object.entries(req.params ?? {})) {
    if (value !== undefined) out.push({ source: 'param', key, value });
  }
  for (const body of [req.body, ...req.bodyOthers])
    if (body !== undefined) append(out, bodyValues(body, req.contentType, req.bodyBytes));
  return out;
}

export function normalizeRequest(req: RequestLike): NormalizedRequest {
  const { rawPath, rawQuery, looseQuery } = splitTarget(req.url);
  const headers = collectHeaders(req.headers);
  const contentType = headers.get('content-type') ?? '';
  const body = readBody(req, contentType);
  let values: UserValue[] | undefined;
  return {
    method: req.method.toUpperCase(),
    rawPath,
    path: canonicalPath(rawPath),
    rawQuery,
    query: [rawQuery, looseQuery ?? ''].flatMap((text) => parseUrlEncoded(text, MAX_HEAD_FIELDS)),
    headers,
    cookies: parseCookies(headers.get('cookie')),
    contentType,
    body: body.text,
    bodyOthers: body.others ?? [],
    bodyBytes: typeof req.body === 'string' ? undefined : req.body,
    bodyTruncated: req.bodyTruncated === true || body.unread,
    socketIp: req.socketIp,
    platformIp: req.platformIp,
    params: req.params,
    get values(): readonly UserValue[] {
      values ??= collectValues(this);
      return values;
    },
  };
}
