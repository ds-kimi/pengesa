import { mediaType, startsJson } from './content-type.ts';
import { graphqlValues, isGraphqlField } from './parse/graphql.ts';
import { flattenJson } from './parse/json.ts';
import { parseMultipart } from './parse/multipart.ts';
import { parseUrlEncoded } from './parse/urlencoded.ts';
import { xmlValues } from './parse/xml.ts';
import type { UserValue } from './types.ts';

export { headerParam, isTextual, mediaType } from './content-type.ts';
export { graphqlValues, isGraphqlField } from './parse/graphql.ts';
export { flattenJson } from './parse/json.ts';
export { parseMultipart } from './parse/multipart.ts';
export { parseUrlEncoded } from './parse/urlencoded.ts';
export { xmlValues } from './parse/xml.ts';
export { decodeAsUtf8, decodeBody, sniffText } from './text/charset.ts';
export { MAX_FIELDS, type UserValue, type ValueSource } from './types.ts';

const URL_ENCODED = 'application/x-www-form-urlencoded';

/** Fields and their names, each a value of its own. */
function pairs(fields: Array<[string, string]>, out: UserValue[]): void {
  for (const [key, value] of fields) {
    out.push({ source: 'body', key, value: key, isKey: true }, { source: 'body', key, value });
  }
}

/** Reads `body` as JSON. False when it is not JSON. */
function json(body: string, out: UserValue[]): boolean {
  let parsed: unknown;
  try {
    // A byte order mark is not JSON, and every body parser drops it.
    parsed = JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return false;
  }
  const from = out.length;
  flattenJson(parsed, out);
  for (const { key, value } of out.slice(from)) {
    if (isGraphqlField(key, value)) out.push(...graphqlValues(value, 'body'));
  }
  return true;
}

/**
 * A body whose type does not say how to read it: `text/plain`, no type, or
 * a type that names something else. The application may parse it as
 * anything, so it is read every way it could be, next to the body as one
 * value.
 */
function untyped(body: string, type: string, out: UserValue[]): void {
  out.push({ source: 'body', key: '', value: body });
  const first = body.trimStart()[0];
  if (first === '{' || first === '[' || first === '"' || first === '\ufeff') json(body, out);
  else if (first === '<' || type.endsWith('xml')) out.push(...xmlValues(body));
  else if (type === 'application/graphql') out.push(...graphqlValues(body, 'body'));
  else if (body.includes('=') && !/\s/.test(body)) pairs(parseUrlEncoded(body), out);
}

/**
 * Turns a body into user values according to its content type. A body that
 * does not parse as its declared type is read as one without a type.
 */
export function bodyValues(body: string, contentType: string): UserValue[] {
  const type = mediaType(contentType);
  const out: UserValue[] = [];
  if (type === 'application/json' || type.endsWith('+json')) {
    if (json(body, out)) return out;
  } else if (type === URL_ENCODED || type === 'multipart/form-data') {
    const isUrlEncoded = type === URL_ENCODED;
    pairs(isUrlEncoded ? parseUrlEncoded(body) : parseMultipart(body, contentType), out);
    // `request.json()` reads JSON under any type, and no form starts like JSON.
    if (startsJson(body)) untyped(body, type, out);
    return out;
  }
  untyped(body, type, out);
  return out;
}
