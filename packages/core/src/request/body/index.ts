import { mediaType } from './content-type.ts';
import { flattenJson } from './json.ts';
import { parseMultipart } from './multipart.ts';
import type { UserValue } from './types.ts';
import { parseUrlEncoded } from './urlencoded.ts';

export { headerParam, isTextual, mediaType } from './content-type.ts';
export { flattenJson } from './json.ts';
export { parseMultipart } from './multipart.ts';
export { MAX_DEPTH, MAX_FIELDS, type UserValue, type ValueSource } from './types.ts';
export { parseUrlEncoded } from './urlencoded.ts';

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

/**
 * Turns a body into user values according to its content type. A body that
 * does not parse as its declared type is inspected as one raw value.
 */
export function bodyValues(body: string, contentType: string): UserValue[] {
  const type = mediaType(contentType);
  const out: UserValue[] = [];
  if (type === 'application/json' || type.endsWith('+json')) {
    const parsed = parseJson(body);
    if (parsed !== undefined) {
      flattenJson(parsed, out);
      return out;
    }
  } else if (type === 'application/x-www-form-urlencoded') {
    for (const [key, value] of parseUrlEncoded(body)) {
      out.push({ source: 'body', key, value: key, isKey: true }, { source: 'body', key, value });
    }
    return out;
  } else if (type === 'multipart/form-data') {
    for (const [key, value] of parseMultipart(body, contentType))
      out.push({ source: 'body', key, value });
    return out;
  }
  out.push({ source: 'body', key: '', value: body });
  return out;
}
