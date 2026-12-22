import { stripped } from '../stripped.ts';

/** A path cut at `/` and `\`; Windows takes both, and so do many decoders. */
export function segmentsOf(path: string): string[] {
  return path.split(/[\\/]/);
}

/**
 * What is left of a relative path once its `..` segments are applied, when
 * it climbs above the directory it starts in; undefined when it never does.
 * `../../etc/passwd` gives `etc/passwd`, `a/../b` gives undefined.
 */
export function escapedTail(value: string): string[] | undefined {
  const kept: string[] = [];
  let escaped = false;
  for (const segment of segmentsOf(value)) {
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
export function normalForm(path: string): string {
  const kept: string[] = [];
  for (const segment of segmentsOf(path)) {
    if (segment === '..') kept.pop();
    else if (segment !== '' && segment !== '.') kept.push(segment);
  }
  return `/${kept.join('/')}${kept.length && /[\\/]$/.test(path) ? '/' : ''}`;
}

const ABSOLUTE = /^(?:[\\/]|[A-Za-z]:[\\/])/;

/** True for a `file:` URL, in any spelling the URL parser takes. */
export function isFileUrl(value: string): boolean {
  return /^file:/i.test(stripped(value));
}

/** True when the value names a place from the root: `/x`, `C:\x`, `\\host`, `file:`. */
export function isAbsolute(value: string): boolean {
  return ABSOLUTE.test(value) || isFileUrl(value);
}
