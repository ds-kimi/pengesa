import { percentDecode } from '../../decode/percent.ts';
import { INNER_SLASH, pathReadings } from './readings.ts';

/** The escape of a letter, a digit, `-`, `.`, `_` or `~`, which no client has a reason to send. */
const NEEDLESS = /%(?=2[de]|3\d|[46][1-9a-f]|[57][\da]|5f|7e)/gi;

/**
 * The path as a router compares it with a route before it decodes anything:
 * Express runs `/:slug` for `/%68ealth`, every router does for
 * `/%2568ealth`, and `//health` is not `/health`. What cannot be sent bare
 * is decoded, once.
 */
function comparedPath(rawPath: string): string {
  return percentDecode(rawPath.replace(NEEDLESS, '%25')).replace(/\/(?=\/)/g, `/${INNER_SLASH}`);
}

/** The readings of a path that must all match to open it. */
export function openingReadings(rawPath: string): readonly string[] {
  return [...pathReadings(rawPath), comparedPath(rawPath)];
}
