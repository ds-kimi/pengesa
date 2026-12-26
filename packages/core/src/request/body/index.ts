import { web } from '../../web.ts';
import { isMultipart, mediaTypes, startsJson } from './content-type.ts';
import { nameParts } from './parse/field-name.ts';
import { graphqlValues, isGraphqlField } from './parse/graphql.ts';
import { flattenJson } from './parse/json.ts';
import { multipartForms } from './parse/multipart/index.ts';
import { documentsIn } from './parse/packets.ts';
import { parseUrlEncoded } from './parse/urlencoded.ts';
import { xmlValues } from './parse/xml/index.ts';
import { byteText } from './text/bytes.ts';
import { charsetsOf } from './text/charset.ts';
import { append, isReached, type Limit, MAX_FIELDS, type UserValue } from './types.ts';

export { isMultipart, isTextual, mediaType, mediaTypes } from './content-type.ts';
export { isCrowded } from './listed.ts';
export { nameParts } from './parse/field-name.ts';
export { graphqlValues, isGraphqlField } from './parse/graphql.ts';
export { flattenJson } from './parse/json.ts';
export { parseMultipart } from './parse/multipart/index.ts';
export { parseUrlEncoded } from './parse/urlencoded.ts';
export { xmlValues } from './parse/xml/index.ts';
export { charsetForms, charsetsOf, decodeBody, keepsAscii } from './text/charset.ts';
export { sniffText } from './text/sniff.ts';
export {
  append,
  type Limit,
  MAX_FIELDS,
  MAX_HEAD_FIELDS,
  type UserValue,
  type ValueSource,
} from './types.ts';

const utf8 = new web.TextEncoder();
const URL_ENCODED = 'application/x-www-form-urlencoded';
const GRAPHQL = /^\s*(?:[{#]|query\b|mutation\b|subscription\b|fragment\b)/;
/** A field with longer JSON is not looked into where the forms of a value are made. */
const LONG_FIELD = 8_192;

/**
 * Fields and their names, each a value of its own. A field can carry a
 * GraphQL document, or JSON: `operations` of a GraphQL upload, the
 * arguments of a server action.
 */
function pairs(fields: Array<[string, string]>, out: UserValue[], limit: Limit): void {
  for (const [key, value] of fields) {
    for (const name of nameParts(key)) out.push({ source: 'body', key, value: name, isKey: true });
    out.push({ source: 'body', key, value });
    if (isGraphqlField(key, value)) append(out, graphqlValues(value, 'body', limit));
    if ((key === 'operations' || value.length > LONG_FIELD) && startsJson(value))
      json(value, out, limit);
  }
}

/** Reads `body` as JSON. False when it is not JSON. */
function json(body: string, out: UserValue[], limit: Limit): boolean {
  let parsed: unknown;
  try {
    // A byte order mark is not JSON, and every body parser drops it.
    parsed = JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return false;
  }
  const from = out.length;
  flattenJson(parsed, out, limit);
  for (const { key, value } of out.slice(from)) {
    if (isGraphqlField(key, value)) append(out, graphqlValues(value, 'body', limit));
  }
  return true;
}

/**
 * A body whose type does not say how to read it: `text/plain`, no type, or
 * a type that names something else. The application may parse it as
 * anything, so it is read every way it could be, next to the body as one
 * value. The client writes it: how it starts rules nothing out but JSON.
 */
function untyped(body: string, out: UserValue[], limit: Limit): void {
  out.push({ source: 'body', key: '', value: body });
  if (startsJson(body) && json(body, out, limit)) return;
  let pieces = 0;
  for (const text of documentsIn(body)) {
    if (isReached(limit, Math.max(out.length, pieces++))) {
      // Full, as `limit` empty packets hide the next one: whoever counts the values has to see it.
      while (typeof limit === 'number' && out.length < limit)
        out.push({ source: 'body', key: '', value: '' });
      break;
    }
    if (text) json(text, out, limit);
  }
  if (GRAPHQL.test(body)) append(out, graphqlValues(body, 'body', limit));
  if (body.includes('<')) append(out, xmlValues(body, limit));
  if (body.includes('=')) pairs(parseUrlEncoded(body, limit), out, limit);
}

/** The fields of a body sent as a form, in both ways when the type names both. */
function form(
  body: string,
  contentType: string,
  bytes: Uint8Array | undefined,
  limit: Limit,
): UserValue[] {
  const out: UserValue[] = [];
  if (mediaTypes(contentType).includes(URL_ENCODED))
    pairs(parseUrlEncoded(body, limit, charsetsOf(contentType)), out, limit);
  if (isMultipart(contentType))
    pairs(multipartForms(byteText(bytes ?? utf8.encode(body)), contentType, limit), out, limit);
  return out;
}

/**
 * Turns a body into user values according to its content type. A body that
 * does not parse as its declared type is read as one without a type.
 * `bytes` is the same body as it was sent, for multipart. Each way of reading
 * it stops at `limit`.
 */
export function bodyValues(
  body: string,
  contentType: string,
  bytes?: Uint8Array,
  limit: Limit = MAX_FIELDS,
): UserValue[] {
  const [type = '', ...others] = mediaTypes(contentType);
  const out = form(body, contentType, bytes, limit);
  // `request.json()` reads JSON under any type, and no form starts like JSON or XML.
  if (out.length && !others.length && !startsJson(body) && !/^\s*</.test(body)) return out;
  if (
    !out.length &&
    (type === 'application/json' || type.endsWith('+json')) &&
    json(body, out, limit)
  )
    return out;
  untyped(body, out, limit);
  return out;
}
