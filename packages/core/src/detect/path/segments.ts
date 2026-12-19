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

const ABSOLUTE = /^(?:[\\/]|[A-Za-z]:[\\/]|file:)/;

/** True when the value names a place from the root: `/x`, `C:\x`, `\\host`, `file:`. */
export function isAbsolute(value: string): boolean {
  return ABSOLUTE.test(value);
}
