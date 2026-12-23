import {
  bodyValues,
  charsetForms,
  charsetsOf,
  decodeBody,
  graphqlValues,
  isGraphqlField,
  isTextual,
  keepsAscii,
  nameParts,
  parseUrlEncoded,
  sniffText,
} from './body/index.ts';
import { MAX_HEAD_FIELDS, type UserValue } from './body/types.ts';
import { collectHeaders, parseCookies, splitTarget } from './headers.ts';
import { canonicalPath } from './paths.ts';
import type { NormalizedRequest, RequestLike } from './types.ts';

/** Headers whose value is a credential; never treated as matching input. */
const SKIP_HEADERS = new Set(['cookie', 'authorization', 'proxy-authorization']);

/** Headers a framework cuts before the application sees them: `req.ip`, `req.hostname`. */
const CUT_HEADERS = /^(?::authority|host|forwarded|x-forwarded-.*)$/;

/**
 * What an application that serves each customer on a name of its own takes out
 * of a host: one label (`req.subdomains`), all but the last, or all but `www`.
 */
function hostParts(host: string): string[] {
  const labels = host.split('.');
  const most = Math.min(labels.length, 4);
  const starts = Array.from({ length: most }, (_, cut) => labels.slice(0, -cut - 1).join('.'));
  return [...labels, ...starts, host.replace(/^www\./i, '')];
}

/**
 * The parts of such a header: Express takes one entry of the list, and the
 * host without its port. Plain names and addresses are left out, since no
 * check needs them and a host alone would claim every port of it.
 */
function headerParts(key: string, value: string): string[] {
  if (!CUT_HEADERS.test(key) || /^[\w.:,[\] -]*$/.test(value)) return [];
  const entries = value.split(',').map((entry) => entry.trim());
  const hosts = entries.map((entry) => entry.split(':', 1)[0] as string);
  const parts = [...entries, ...hosts, ...hosts.flatMap(hostParts)];
  return [...new Set(parts)].filter((part) => part !== value && /[^\w.:[\]-]/.test(part));
}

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
  const charsets = charsetsOf(contentType);
  // A parser told to take every type still decodes the charset it is given. An
  // upload sent as `image/png; charset=binary` is no text all the same.
  const isText = isTextual(contentType) || !charsets.every(keepsAscii);
  const text = isText ? decodeBody(body, contentType) : sniffText(body);
  if (!isText && text === undefined) return { unread: false };
  return {
    text,
    others: charsetForms(body, charsets).filter((form) => form !== text),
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
    if (isGraphqlField(key, value)) out.push(...graphqlValues(value, 'query', MAX_HEAD_FIELDS));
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
    if (body !== undefined) out.push(...bodyValues(body, req.contentType, req.bodyBytes));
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
