import { web } from '../web.ts';
import { bodyValues, isTextual, parseUrlEncoded } from './body/index.ts';
import type { UserValue } from './body/types.ts';
import { collectHeaders, parseCookies, splitTarget } from './headers.ts';
import { canonicalPath } from './paths.ts';
import type { NormalizedRequest, RequestLike } from './types.ts';

const utf8 = new web.TextDecoder('utf-8', { fatal: false });

/** Headers whose value is a credential; never treated as matching input. */
const SKIP_HEADERS = new Set(['cookie', 'authorization', 'proxy-authorization']);

function readBody(req: RequestLike, contentType: string): string | undefined {
  if (req.body === undefined || !isTextual(contentType)) return undefined;
  const body = typeof req.body === 'string' ? req.body : utf8.decode(req.body);
  return body === '' ? undefined : body;
}

/** Every client-controlled value of a request, in a fixed order. */
export function collectValues(req: Omit<NormalizedRequest, 'values'>): UserValue[] {
  const out: UserValue[] = [{ source: 'path', key: '', value: req.rawPath }];
  for (const [key, value] of req.query) {
    out.push({ source: 'query', key, value: key, isKey: true }, { source: 'query', key, value });
  }
  for (const [key, value] of req.headers) {
    if (!SKIP_HEADERS.has(key)) out.push({ source: 'header', key, value });
  }
  for (const [key, value] of req.cookies) out.push({ source: 'cookie', key, value });
  for (const [key, value] of Object.entries(req.params ?? {})) {
    if (value !== undefined) out.push({ source: 'param', key, value });
  }
  if (req.body !== undefined) out.push(...bodyValues(req.body, req.contentType));
  return out;
}

export function normalizeRequest(req: RequestLike): NormalizedRequest {
  const { rawPath, rawQuery } = splitTarget(req.url);
  const headers = collectHeaders(req.headers);
  const contentType = headers.get('content-type') ?? '';
  let values: UserValue[] | undefined;
  return {
    method: req.method.toUpperCase(),
    rawPath,
    path: canonicalPath(rawPath),
    rawQuery,
    query: parseUrlEncoded(rawQuery),
    headers,
    cookies: parseCookies(headers.get('cookie')),
    contentType,
    body: readBody(req, contentType),
    bodyTruncated: req.bodyTruncated === true,
    socketIp: req.socketIp,
    platformIp: req.platformIp,
    params: req.params,
    get values(): readonly UserValue[] {
      values ??= collectValues(this);
      return values;
    },
  };
}
