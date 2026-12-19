import { flattenJson } from '../../request/body/json.ts';
import type { UserValue } from '../../request/body/types.ts';

/** Fields read from one request value that is itself JSON. */
const MAX_PARSED_FIELDS = 64;

/**
 * The request values, plus the fields of every value that is a JSON object:
 * `?filter={"role":{"$ne":"x"}}` reaches the driver through `JSON.parse`,
 * and its operator is in the content of a field, not in a name.
 */
export function withParsedJson(values: readonly UserValue[]): UserValue[] {
  const out = [...values];
  for (const { value, source } of values) {
    if (value[0] !== '{' && value[0] !== '[') continue;
    try {
      const parsed: UserValue[] = [];
      flattenJson(JSON.parse(value), parsed, MAX_PARSED_FIELDS);
      out.push(...parsed.map((field) => ({ ...field, source })));
    } catch {
      // Not JSON after all.
    }
  }
  return out;
}
