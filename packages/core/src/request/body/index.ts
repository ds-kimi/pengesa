import { web } from '../../web.ts';
import { isMultipart, mediaTypes, startsJson } from './content-type.ts';
import { graphqlValues, isGraphqlField } from './parse/graphql.ts';
import { flattenJson } from './parse/json.ts';
import { multipartForms } from './parse/multipart/index.ts';
import { packetTexts } from './parse/packets.ts';
import { nameParts, parseUrlEncoded } from './parse/urlencoded.ts';
import { xmlValues } from './parse/xml/index.ts';
import { byteText } from './text/bytes.ts';
import { charsetsOf } from './text/charset.ts';
import { MAX_FIELDS, type UserValue } from './types.ts';

export { isMultipart, isTextual, mediaType, mediaTypes } from './content-type.ts';
export { graphqlValues, isGraphqlField } from './parse/graphql.ts';
export { flattenJson } from './parse/json.ts';
export { parseMultipart } from './parse/multipart/index.ts';
export { nameParts, parseUrlEncoded } from './parse/urlencoded.ts';
export { xmlValues } from './parse/xml/index.ts';
export { charsetForms, charsetsOf, decodeBody, keepsAscii } from './text/charset.ts';
export { sniffText } from './text/sniff.ts';
export { MAX_FIELDS, MAX_HEAD_FIELDS, type UserValue, type ValueSource } from './types.ts';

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
function pairs(fields: Array<[string, string]>, out: UserValue[]): void {
  for (const [key, value] of fields) {
    for (const name of nameParts(key)) out.push({ source: 'body', key, value: name, isKey: true });
    out.push({ source: 'body', key, value });
    if (isGraphqlField(key, value)) out.push(...graphqlValues(value, 'body'));
    if ((key === 'operations' || value.length > LONG_FIELD) && startsJson(value)) json(value, out);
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
 * value. The client writes it: how it starts rules nothing out but JSON.
 */
function untyped(body: string, out: UserValue[]): void {
  out.push({ source: 'body', key: '', value: body });
  if (startsJson(body)) {
    if (json(body, out)) return;
    // One document a line, as in `application/x-ndjson`.
    for (const line of body.split('\n', MAX_FIELDS)) if (startsJson(line)) json(line, out);
  }
  for (const text of packetTexts(body)) json(text, out);
  if (GRAPHQL.test(body)) out.push(...graphqlValues(body, 'body'));
  if (body.includes('<')) out.push(...xmlValues(body));
  if (body.includes('=')) pairs(parseUrlEncoded(body), out);
}

/** The fields of a body sent as a form, in both ways when the type names both. */
function form(body: string, contentType: string, bytes: Uint8Array | undefined): UserValue[] {
  const out: UserValue[] = [];
  if (mediaTypes(contentType).includes(URL_ENCODED))
    pairs(parseUrlEncoded(body, MAX_FIELDS, charsetsOf(contentType)), out);
  if (isMultipart(contentType))
    pairs(multipartForms(byteText(bytes ?? utf8.encode(body)), contentType), out);
  return out;
}

/**
 * Turns a body into user values according to its content type. A body that
 * does not parse as its declared type is read as one without a type.
 * `bytes` is the same body as it was sent, for multipart.
 */
export function bodyValues(body: string, contentType: string, bytes?: Uint8Array): UserValue[] {
  const [type = '', ...others] = mediaTypes(contentType);
  const out = form(body, contentType, bytes);
  // `request.json()` reads JSON under any type, and no form starts like JSON or XML.
  if (out.length && !others.length && !startsJson(body) && !/^\s*</.test(body)) return out;
  if (!out.length && (type === 'application/json' || type.endsWith('+json')) && json(body, out))
    return out;
  untyped(body, out);
  return out;
}
