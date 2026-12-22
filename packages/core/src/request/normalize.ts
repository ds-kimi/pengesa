import {
  binaryText,
  bodyValues,
  charsetForms,
  charsetOf,
  decodeBody,
  graphqlValues,
  isGraphqlField,
  isTextual,
  mediaType,
  nameParts,
  parseUrlEncoded,
  sniffText,
} from './body/index.ts';
import type { UserValue } from './body/types.ts';
import { collectHeaders, parseCookies, splitTarget } from './headers.ts';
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
    return body === '' ? { unread: false } : { text: body, unread: false };
  if (!body.length) return { unread: false };
  if (!isTextual(contentType)) return { text: sniffText(body), unread: false };
  const text = decodeBody(body, contentType);
  return {
    text,
    others: charsetForms(body, charsetOf(contentType)).filter((form) => form !== text),
    unread: text === undefined,
  };
}

/** Every client-controlled value of a request, in a fixed order. */
export function collectValues(req: Omit<NormalizedRequest, 'values'>): UserValue[] {
  const out: UserValue[] = [{ source: 'path', key: '', value: req.rawPath }];
  for (const [key, value] of req.query) {
    for (const name of nameParts(key)) out.push({ source: 'query', key, value: name, isKey: true });
    out.push({ source: 'query', key, value });
    // GraphQL over GET carries the document in `?query=`.
    if (isGraphqlField(key, value)) out.push(...graphqlValues(value, 'query'));
  }
  for (const [key, value] of req.headers) {
    if (!SKIP_HEADERS.has(key)) out.push({ source: 'header', key, value });
  }
  for (const [key, value] of req.cookies) out.push({ source: 'cookie', key, value });
  for (const [key, value] of Object.entries(req.params ?? {})) {
    if (value !== undefined) out.push({ source: 'param', key, value });
  }
  const parts = mediaType(req.contentType).startsWith('multipart/');
  const binary = parts && req.bodyBytes ? binaryText(req.bodyBytes) : undefined;
  for (const body of [req.body, ...req.bodyOthers])
    if (body !== undefined) out.push(...bodyValues(body, req.contentType, binary));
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
    query: [...parseUrlEncoded(rawQuery), ...parseUrlEncoded(looseQuery ?? '')],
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
