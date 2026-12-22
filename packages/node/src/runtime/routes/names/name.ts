const DIGITS = /^\d+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^[0-9a-f]+$/i;

/**
 * The route a path belongs to: every segment that looks like an id (digits,
 * a UUID, a hex string holding both digits and letters, a token, an address)
 * becomes `:id`, so
 * `/users/42` and `/users/43` count as one route.
 */
export function routePath(path: string): string {
  return path
    .split('/')
    .map((segment) => (segment && isId(segment) ? ':id' : segment))
    .join('/');
}

// Letters and at least two digits in a row of 16 or more: a token, a cuid, a key.
const TOKEN = /^(?=.*\d.*\d)(?=.*[a-z])[\w.~-]{16,}$/i;
// An address, a blank or a control character: somebody wrote this, no route has it.
const WRITTEN = /[@\s\p{C}<>"'`]/u;
const MAX_SEGMENT = 64;

function isId(segment: string): boolean {
  if (DIGITS.test(segment) || UUID.test(segment)) return true;
  if (segment.length > MAX_SEGMENT || TOKEN.test(segment) || WRITTEN.test(segment)) return true;
  // Words made of hex letters (`/add`, `/cafe`, `/deadbeef`) are names: an
  // id has at least 8 characters with both digits and letters.
  return segment.length >= 8 && HEX.test(segment) && /\d/.test(segment) && /[a-f]/i.test(segment);
}

const NAME = /^[\w$][\w.$[\]-]{0,63}$/;

/**
 * The name of a parameter or a key, or `:name` for one no program would
 * choose. `?ann@example.com` and `{ "ann@example.com": 1 }` hold a value
 * where a name goes, and a client can send a name of a megabyte.
 */
export function fieldName(name: string): string {
  return NAME.test(name) && !(name.length >= 8 && isId(name)) ? name : ':name';
}
