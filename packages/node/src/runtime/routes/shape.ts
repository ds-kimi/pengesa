import { fieldName } from './names/name.ts';

/** The JSON type of a value, as `pengesa routes` prints it. */
function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/**
 * Key paths of a JSON body with the type found there, never the value:
 * `user.name` → `string`, `items[].id` → `number`. Stops at `max` paths and
 * a depth of 8, so a hostile body costs a bounded walk.
 */
export function jsonKeys(text: string, max: number): Map<string, string> {
  const keys = new Map<string, string>();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return keys;
  }
  const walk = (value: unknown, path: string, depth: number): void => {
    if (keys.size >= max || depth > 8) return;
    if (path) keys.set(path, typeOf(value));
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 20)) walk(item, `${path}[]`, depth + 1);
    } else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        const name = fieldName(key);
        walk(inner, path ? `${path}.${name}` : name, depth + 1);
      }
    }
  };
  walk(parsed, '', 0);
  return keys;
}
