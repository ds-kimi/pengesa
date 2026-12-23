import { percentDecodeDeep } from '../../decode/percent.ts';
import { flattenJson } from '../../request/body/parse/json.ts';
import { MAX_FIELDS, type UserValue } from '../../request/body/types.ts';
import { base64Texts } from '../base64/text.ts';

/** Fields read from all the values of a request that are themselves JSON. */
const MAX_PARSED_FIELDS = 8 * MAX_FIELDS;

/**
 * The JSON a value holds, in the forms an application unpacks without
 * thinking of it as decoding: as it is, after the `j:` that cookie-parser
 * strips from a JSON cookie, or as base64.
 */
function jsonIn(value: string): string | undefined {
  const cookie = value.startsWith('j:') ? [value.slice(2)] : [];
  const forms = [value, ...cookie, ...base64Texts(value).texts];
  return forms.find((form) => form[0] === '{' || form[0] === '[');
}

/**
 * The request values, plus the fields of every value that is a JSON object:
 * `?filter={"role":{"$ne":"x"}}` reaches the driver through `JSON.parse`,
 * and its operator is in the content of a field, not in a name. A field
 * name that is still percent-encoded is added decoded as well, for the
 * application that decodes a second time.
 */
export function withParsedJson(values: readonly UserValue[]): UserValue[] {
  const out = [...values];
  const limit = values.length + MAX_PARSED_FIELDS;
  for (const entry of values) {
    if (entry.key.includes('%')) out.push({ ...entry, key: percentDecodeDeep(entry.key) });
    const json = out.length < limit ? jsonIn(entry.value) : undefined;
    if (json === undefined) continue;
    try {
      const parsed: UserValue[] = [];
      flattenJson(JSON.parse(json), parsed, limit - out.length);
      // The name says what it is for: a filter in `?filter={...}`. A name that is JSON itself does not.
      const above = entry.isKey || !entry.key ? '' : `${entry.key}.`;
      for (const field of parsed)
        out.push({ ...field, key: `${above}${field.key}`, source: entry.source });
    } catch {
      // Not JSON after all.
    }
  }
  return out;
}
