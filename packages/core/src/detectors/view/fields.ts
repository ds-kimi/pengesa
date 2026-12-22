import { mediaType, parseMultipart, parseUrlEncoded } from '../../request/body/index.ts';
import type { NormalizedRequest } from '../../request/types.ts';

type Pairs = ReadonlyArray<readonly [string, string]>;

/** Fields by name, a repeated one as a list. No prototype: a client picks the names. */
export function byName(pairs: Pairs): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = Object.create(null);
  for (const [name, value] of pairs) {
    const known = out[name];
    if (known === undefined) out[name] = value;
    else if (Array.isArray(known)) known.push(value);
    else out[name] = [known, value];
  }
  return out;
}

/** JSON whatever type it was sent as, since a handler may parse it anyway. */
export function parseBody(request: NormalizedRequest): unknown {
  const { body, contentType } = request;
  if (body === undefined) return undefined;
  const type = mediaType(contentType);
  if (type === 'multipart/form-data') return byName(parseMultipart(body, contentType));
  if (type === 'application/x-www-form-urlencoded') return byName(parseUrlEncoded(body));
  try {
    return JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return undefined;
  }
}
