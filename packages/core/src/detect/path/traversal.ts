import { web } from '../../web.ts';
import type { Candidate } from '../candidates.ts';
import type { SinkMatch } from '../match.ts';
import { besideFolder } from './climb/beside.ts';
import { climbs } from './climb/climb.ts';
import { secretName } from './secret.ts';
import { isAbsolute, isFileUrl, normalForm } from './segments.ts';

/**
 * An absolute value that the path starts with and that reaches its last
 * segment: the request chose the file from the root. A value that is only a
 * directory above the file (`/usr` in `/usr/lib/x.js`) is left alone, so a
 * request for the URL `/usr` does not make every read under it suspect.
 */
function replacesRoot(path: string, value: string): string | undefined {
  if (!isAbsolute(value)) return undefined;
  const target = normalForm(path);
  const root = normalForm(value);
  if (root === '/') return undefined;
  // `resolve` drops the slash at the end of `/etc/`.
  const names =
    `${target}/` === root || (target.startsWith(root) && !target.slice(root.length).includes('/'));
  return names ? 'value is an absolute path that names the file' : undefined;
}

/**
 * `fs` accepts a `file:` URL object, so `new URL(value)` from a request
 * names a file by its path part. Both sides are read the way the URL parser
 * and `fs` read them: `\` is `/`, `.` and `..` are applied, `%xx` is
 * decoded, and a drive letter loses the slash before it, so
 * `file://C:\x\y`, `file:///C:/x/y` and `C:/x/y` are one file.
 */
function withoutFileScheme(value: string): string {
  if (!isFileUrl(value)) return value;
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
 * A plain name that climbs nowhere: `/file?name=.env`. The file opened holds
 * secrets and the request spelled its name.
 */
function namesSecret(path: string, value: string): string | undefined {
  const name = secretName(path);
  return name && name === secretName(value) ? 'value names a file that holds secrets' : undefined;
}

/**
 * Looks for a request value that decides where a file path points: it
 * climbs out of the directory the application put it in, it is the
 * absolute path itself, or it is the name of a secret file. `path` is the argument of the file system call.
 */
export function detectPathTraversal(
  path: string,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  const target = withoutFileScheme(path);
  for (const candidate of candidates) {
    const value = withoutFileScheme(candidate.text);
    if (value.length < 2) continue;
    const reason =
      climbs(target, value) ?? replacesRoot(target, value) ?? namesSecret(target, value);
    if (reason) return { reason, candidate };
  }
  const candidate = besideFolder(target, candidates);
  return (
    candidate && { reason: 'value names a file that another value, "..", leads to', candidate }
  );
}
