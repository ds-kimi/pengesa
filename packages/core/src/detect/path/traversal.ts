import type { Candidate } from '../candidates.ts';
import type { SinkMatch } from '../match.ts';
import { besideFolder } from './climb/beside.ts';
import { climbs } from './climb/climb.ts';
import { namesDrive } from './climb/drive.ts';
import { isAbsolute } from './reading/absolute.ts';
import { pathInUrl, withoutFileScheme } from './reading/url.ts';
import { secretNames } from './secret.ts';
import { normalForm, separatorsOf } from './segments.ts';

/**
 * An absolute value that the path starts with and that reaches its last
 * segment: the request chose the file from the root. A value that is only a
 * directory above the file (`/usr` in `/usr/lib/x.js`) is left alone, so a
 * request for the URL `/usr` does not make every read under it suspect.
 */
function replacesRoot(path: string, value: string): string | undefined {
  if (!isAbsolute(value)) return undefined;
  const target = normalForm(path);
  const names = separatorsOf(value).some((cut) => reaches(target, normalForm(value, cut)));
  return names ? 'value is an absolute path that names the file' : undefined;
}

/** True when `root` is `target`, or all of it but the end of its last name. */
function reaches(target: string, root: string): boolean {
  if (root === '/') return false;
  // `resolve` drops the slash at the end of `/etc/`, and an application adds one.
  if (target.replace(/\/$/, '') === root.replace(/\/$/, '')) return true;
  return target.startsWith(root) && !target.slice(root.length).includes('/');
}

/**
 * A plain name that climbs nowhere: `/file?name=.env`. The file opened holds
 * secrets and the request spelled its name.
 */
function namesSecret(path: string, value: string): string | undefined {
  const asked = secretNames(value);
  const names = asked.length > 0 && secretNames(path).some((name) => asked.includes(name));
  return names ? 'value names a file that holds secrets' : undefined;
}

/** Why `value` decides where `path` points, or undefined. */
function decides(path: string, value: string | undefined): string | undefined {
  if (value === undefined || value.length < 2) return undefined;
  const away = climbs(path, value) ?? replacesRoot(path, value) ?? namesDrive(path, value);
  return away ?? namesSecret(path, value);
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
    const reason = decides(target, value) ?? decides(target, pathInUrl(candidate.text));
    if (reason) return { reason, candidate };
  }
  const candidate = besideFolder(target, candidates);
  return (
    candidate && { reason: 'value names a file that another value, "..", leads to', candidate }
  );
}
