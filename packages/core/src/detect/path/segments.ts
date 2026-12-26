/** A path cut at `/` and `\`; Windows takes both, and so do many decoders. */
const EITHER = /[\\/]/;

/**
 * The ways a value can be cut into names. Outside Windows `\` is a letter:
 * `a\b\c/../../key` is one name and two steps up there, and climbs, where
 * three names and two steps would not.
 */
export function separatorsOf(value: string): ReadonlyArray<string | RegExp> {
  return value.includes('\\') && value.includes('/') ? [EITHER, '/'] : [EITHER];
}

export function segmentsOf(path: string, separator: string | RegExp = EITHER): string[] {
  return path.split(separator);
}

/**
 * `C:..\key` is a relative path of Windows, which `resolve(base, value)` applies
 * to `base` when that is on the same drive. As a name, `C:..` would pay for a `..`.
 */
function withoutDrive(value: string): string {
  return value.replace(/^[a-z]:(?![\\/])/i, '');
}

/**
 * What is left of a relative path once its `..` segments are applied, when
 * it climbs above the directory it starts in; undefined when it never does.
 * `../../etc/passwd` gives `etc/passwd`, `a/../b` gives undefined.
 */
export function escapedTail(value: string, separator?: string | RegExp): string[] | undefined {
  const kept: string[] = [];
  let escaped = false;
  for (const segment of segmentsOf(withoutDrive(value), separator)) {
    if (segment === '' || segment === '.') continue;
    if (segment !== '..') kept.push(segment);
    else if (kept.length) kept.pop();
    else escaped = true;
  }
  return escaped ? kept : undefined;
}

/**
 * An absolute path as `resolve` and the file system read it, with `/` for
 * `\`: `/etc//passwd`, `/etc/./passwd` and `/x/../etc/passwd` are all
 * `/etc/passwd`. A slash at the end is kept, since it says "a directory".
 */
export function normalForm(path: string, separator?: string | RegExp): string {
  const kept: string[] = [];
  for (const segment of segmentsOf(path, separator)) {
    if (segment === '..') kept.pop();
    else if (segment !== '' && segment !== '.') kept.push(segment);
  }
  return `/${kept.join('/')}${kept.length && /[\\/]$/.test(path) ? '/' : ''}`;
}

/**
 * How many directories a value climbs above the one it starts in. A name
 * that a later `..` takes back counts for nothing: `x/../../..` is `../..`.
 */
export function levelsUp(value: string, separator: string | RegExp): number {
  let depth = 0;
  let lowest = 0;
  for (const segment of segmentsOf(withoutDrive(value), separator)) {
    if (segment === '' || segment === '.') continue;
    depth += segment === '..' ? -1 : 1;
    lowest = Math.min(lowest, depth);
  }
  return -lowest;
}
