import type { Candidate } from '../candidates.ts';
import type { SinkMatch } from '../match.ts';
import { escapedTail, isAbsolute, segmentsOf } from './segments.ts';

/** True when `path` ends with the segments `tail`, on a segment boundary. */
function endsWith(path: string, tail: readonly string[]): boolean {
  const segments = segmentsOf(path).filter((segment) => segment !== '');
  if (!tail.length || tail.length > segments.length) return false;
  const offset = segments.length - tail.length;
  return tail.every((segment, i) => segments[offset + i] === segment);
}

/**
 * A value that climbs out of its directory, found in the path either as it
 * was sent or after `path.join` or `path.resolve` applied its `..`: the
 * path then no longer holds the value, but it ends with what the climb left.
 */
function climbs(path: string, value: string): string | undefined {
  const tail = escapedTail(value);
  if (!tail) return undefined;
  if (path.includes(value)) return 'value holds ".." segments that leave its directory';
  return endsWith(path, tail) ? 'path is where the ".." segments of a value lead' : undefined;
}

/**
 * An absolute value that the path starts with and that reaches its last
 * segment: the request chose the file from the root. A value that is only a
 * directory above the file (`/usr` in `/usr/lib/x.js`) is left alone, so a
 * request for the URL `/usr` does not make every read under it suspect.
 */
function replacesRoot(path: string, value: string): string | undefined {
  if (!isAbsolute(value) || !path.startsWith(value)) return undefined;
  const rest = path.slice(value.length);
  return /[\\/]/.test(rest) ? undefined : 'value is an absolute path that names the file';
}

/**
 * `fs` accepts a `file:` URL object, so `new URL(value)` from a request
 * names a file by its path part.
 */
function withoutFileScheme(value: string): string {
  return value.replace(/^file:(?:\/\/[^/]*)?(?=\/)/i, '');
}

/**
 * Looks for a request value that decides where a file path points: it
 * climbs out of the directory the application put it in, or it is the
 * absolute path itself. `path` is the argument of the file system call.
 */
export function detectPathTraversal(
  path: string,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  const target = withoutFileScheme(path);
  for (const candidate of candidates) {
    const value = withoutFileScheme(candidate.text);
    if (value.length < 2) continue;
    const reason = climbs(target, value) ?? replacesRoot(target, value);
    if (reason) return { reason, candidate };
  }
  return undefined;
}
