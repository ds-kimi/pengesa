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
 * `C:..\key` is a relative path of Windows, which `resolve(base, value)` applies
 * to `base` when that is on the same drive. As a name, `C:..` would pay for a `..`.
 */
export function withoutDrive(value: string): string {
  return value.replace(/^[a-z]:(?![\\/])/i, '');
}
