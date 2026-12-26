import { stripped } from '../../stripped.ts';

const ABSOLUTE = /^(?:[\\/]|[A-Za-z]:[\\/])/;

/** True for a `file:` URL, in any spelling the URL parser takes. */
export function isFileUrl(value: string): boolean {
  return /^file:/i.test(stripped(value));
}

/** True when the value names a place from the root: `/x`, `C:\x`, `\\host`, `file:`. */
export function isAbsolute(value: string): boolean {
  return ABSOLUTE.test(value) || isFileUrl(value);
}
