import { web } from '../../web.ts';
import type { Candidate } from '../candidates.ts';
import type { SinkMatch } from '../match.ts';
import { climbs } from './climb.ts';
import { isAbsolute } from './segments.ts';

/**
 * An absolute value that the path starts with and that reaches its last
 * segment: the request chose the file from the root. A value that is only a
 * directory above the file (`/usr` in `/usr/lib/x.js`) is left alone, so a
 * request for the URL `/usr` does not make every read under it suspect.
 */
function replacesRoot(path: string, value: string): string | undefined {
  // Windows takes `\` and `/` alike: `C:\x` from the request names `C:/x`.
  const [target, root] = [path, value].map((p) => p.replaceAll('\\', '/')) as [string, string];
  if (!isAbsolute(value) || !target.startsWith(root)) return undefined;
  const rest = target.slice(root.length);
  return rest.includes('/') ? undefined : 'value is an absolute path that names the file';
}

/**
 * `fs` accepts a `file:` URL object, so `new URL(value)` from a request
 * names a file by its path part. Both sides are read the way the URL parser
 * and `fs` read them: `\` is `/`, `.` and `..` are applied, `%xx` is
 * decoded, and a drive letter loses the slash before it, so
 * `file://C:\x\y`, `file:///C:/x/y` and `C:/x/y` are one file.
 */
function withoutFileScheme(value: string): string {
  if (!/^file:/i.test(value)) return value;
  let pathname: string;
  try {
    pathname = new web.URL(value).pathname;
  } catch {
    return value;
  }
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // A stray `%`: `fs` refuses such a URL, so the path as written will do.
  }
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path;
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
