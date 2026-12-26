import { percentDecode, percentDecodeDeep } from '../../decode/percent.ts';
import { flattenJson } from '../../request/body/parse/json.ts';
import { MAX_FIELDS, type UserValue } from '../../request/body/types.ts';
import { base64Texts } from '../base64/text.ts';

/**
 * Fields read from all the values of a request that are themselves JSON, as
 * sent, and as many again from those percent-decoded: a value that is JSON in
 * four ways must not use up the place of the next.
 */
const MAX_PARSED_FIELDS = 8 * MAX_FIELDS;
/** Times an application may percent-decode a value that the framework has decoded. */
const MAX_ROUNDS = 3;

/**
 * The forms in which an application reads a value as JSON without thinking of
 * it as decoding: as it is, after the `j:` that cookie-parser strips from a
 * JSON cookie, and as base64, where a byte that is not UTF-8 may stand in a text.
 */
function formsOf(value: string): Set<string> {
  const { texts, asIs } = base64Texts(value);
  return new Set([value, ...(value.startsWith('j:') ? [value.slice(2)] : []), ...texts, ...asIs]);
}

/** The same percent-decoded some more. `{"%24ne":1}` is JSON as sent, and an operator later. */
function decodedOf(forms: ReadonlySet<string>): string[] {
  const all = new Set(forms);
  for (let round = 0; round < MAX_ROUNDS; round++)
    for (const form of [...all]) all.add(percentDecode(form));
  return [...all].filter((form) => !forms.has(form));
}

/** At most `room` fields of the texts that are JSON, which may start with blanks. */
function fieldsOf(texts: Iterable<string>, room: number): UserValue[] {
  const fields: UserValue[] = [];
  for (const text of texts) {
    if (fields.length >= room || !/^\s*[[{]/.test(text)) continue;
    try {
      flattenJson(JSON.parse(text), fields, room);
    } catch {
      // Not JSON after all.
    }
  }
  return fields;
}

// The list of a request does not change, and one request makes many calls.
const read = new WeakMap<readonly UserValue[], readonly UserValue[]>();

/**
 * The request values, plus the fields of every value that is a JSON object:
 * `?filter={"role":{"$ne":"x"}}` reaches the driver through `JSON.parse`,
 * and its operator is in the content of a field, not in a name. A field
 * name that is still percent-encoded is added decoded as well, for the
 * application that decodes a second time.
 */
export function withParsedJson(values: readonly UserValue[]): readonly UserValue[] {
  const known = read.get(values);
  if (known) return known;
  const out = [...values];
  const room = { sent: MAX_PARSED_FIELDS, decoded: MAX_PARSED_FIELDS };
  for (const entry of values) {
    if (entry.key.includes('%')) out.push({ ...entry, key: percentDecodeDeep(entry.key) });
    const forms = formsOf(entry.value);
    const sent = fieldsOf(forms, room.sent);
    const decoded = fieldsOf(decodedOf(forms), room.decoded);
    room.sent -= sent.length;
    room.decoded -= decoded.length;
    // The name says what it is for: a filter in `?filter={...}`. A name that is JSON itself does not.
    const above = entry.isKey || !entry.key ? '' : `${entry.key}.`;
    for (const field of [...sent, ...decoded])
      out.push({ ...field, key: `${above}${field.key}`, source: entry.source });
  }
  read.set(values, out);
  return out;
}
