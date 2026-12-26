import { stripped } from '../../stripped.ts';

const ON_DRIVE = /^([A-Za-z]:)([^\\/].*)$/s;
const ABSOLUTE = /^(?:[\\/]|[A-Za-z]:[\\/])/;

/** True for a `file:` URL, in any spelling the URL parser takes. */
export function isFileUrl(value: string): boolean {
  return /^file:/i.test(stripped(value));
}

/** True when the value names a place from the root: `/x`, `C:\x`, `\\host`, `file:`. */
export function isAbsolute(value: string): boolean {
  return ABSOLUTE.test(value) || isFileUrl(value);
}

/**
 * `C:key` cut into its drive and the rest. On Windows it is `key` in the folder
 * the process has open on that drive: `resolve('D:/public', 'C:key')` leaves
 * `D:` without a `..` or a slash in front.
 */
export function onDrive(value: string): [drive: string, rest: string] | undefined {
  const [, drive, rest] = ON_DRIVE.exec(value) ?? [];
  return drive && rest ? [drive, rest] : undefined;
}
