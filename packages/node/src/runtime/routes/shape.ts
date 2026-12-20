const DIGITS = /^\d+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^[0-9a-f]+$/i;

/**
 * The route a path belongs to: every segment that looks like an id (digits,
 * a UUID, a hex string holding both digits and letters) becomes `:id`, so
 * `/users/42` and `/users/43` count as one route.
 */
export function routePath(path: string): string {
  return path
    .split('/')
    .map((segment) => (segment && isId(segment) ? ':id' : segment))
    .join('/');
}

function isId(segment: string): boolean {
  if (DIGITS.test(segment) || UUID.test(segment)) return true;
  // Words made of hex letters (`/add`, `/cafe`, `/deadbeef`) are names: an
  // id has at least 8 characters with both digits and letters.
  return segment.length >= 8 && HEX.test(segment) && /\d/.test(segment) && /[a-f]/i.test(segment);
}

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
        walk(inner, path ? `${path}.${key}` : key, depth + 1);
      }
    }
  };
  walk(parsed, '', 0);
  return keys;
}
