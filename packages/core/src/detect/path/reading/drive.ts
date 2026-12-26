import { normalForm } from '../segments.ts';

const ON_DRIVE = /^([A-Za-z]:)([^\\/].*)$/s;

/**
 * `C:key` cut into its drive and the rest. On Windows it is `key` in the folder
 * the process has open on that drive: `resolve('D:/public', 'C:key')` leaves
 * `D:` without a `..` or a slash in front.
 */
export function onDrive(value: string): [drive: string, rest: string] | undefined {
  const [, drive, rest] = ON_DRIVE.exec(value) ?? [];
  return drive && rest ? [drive, rest] : undefined;
}

/**
 * Why a value such as `C:key` decides where `path` points, or undefined. Which
 * folder is open there is not known: the end is compared, where an application
 * may have added to the last name.
 */
export function namesDrive(path: string, value: string): string | undefined {
  // `fileURLToPath('file:///C:key')` is `C:key`.
  const [drive, rest] = onDrive(value.replace(/^\//, '')) ?? [];
  if (!rest) return undefined;
  const target = normalForm(path).replace(/\/$/, '');
  // Nothing is left of `C:..`, which is a folder above.
  const tail = normalForm(rest).replace(/\/$/, '');
  if (!`${target}/`.startsWith(`/${drive}/`)) return undefined;
  const at = target.lastIndexOf(tail);
  const names = at >= 0 && !target.slice(at + tail.length).includes('/');
  return names ? 'value names a file of a drive' : undefined;
}
