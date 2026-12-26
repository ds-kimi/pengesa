/**
 * `C:..\key` is a relative path of Windows, which `resolve(base, value)` applies
 * to `base` when that is on the same drive. As a name, `C:..` would pay for a `..`.
 */
export function withoutDrive(value: string): string {
  return value.replace(/^[a-z]:(?![\\/])/i, '');
}
