import type { AllowEntry, ResolvedConfig } from '../types.ts';

const EVERY_PATH = /^\/?\*\*$/;
const ALLOW_KEYS = ['path', 'ip', 'rules'];

/**
 * Warnings for keys of an `allow` entry that mean nothing. Without its
 * `path`, `ip` or `rules` an entry skips more than was meant: `{ path, rule }`
 * turns every rule off on that path. Not refused, so that an upgrade never
 * stops an application from starting.
 */
export function allowKeyWarnings(allow: readonly AllowEntry[]): string[] {
  return allow.flatMap((entry, i) =>
    Object.keys(entry)
      .filter((key) => !ALLOW_KEYS.includes(key))
      .map(
        (key) =>
          `allow[${i}] has an unknown key "${key}", which is ignored: the entry skips ${entry.rules ? `rules ${entry.rules.join(', ')}` : 'every rule'} ${entry.path === undefined ? 'on every path' : `on ${entry.path}`}.`,
      ),
  );
}

/**
 * Warnings for `allow` entries that match every request: what they skip is
 * off, whatever `mode` and `rules` say. An entry for one path is not warned
 * about here, since a health check is a fair use; `doctor` shows it.
 */
export function allowAllWarnings({
  allow,
  rules,
}: Pick<ResolvedConfig, 'allow' | 'rules'>): string[] {
  return allow.flatMap((entry, i) => {
    if (entry.ip !== undefined || !EVERY_PATH.test(entry.path ?? '**')) return [];
    if (!entry.rules)
      return [
        `allow[${i}] skips every rule on every path: pengesa checks nothing. Name its rules.`,
      ];
    const lost = entry.rules.filter((id) => rules[id] === 'block');
    if (!lost.length) return [];
    return [
      `allow[${i}] skips ${lost.join(', ')} on every path, although rules sets it to 'block': it never blocks. Give the entry a path.`,
    ];
  });
}
