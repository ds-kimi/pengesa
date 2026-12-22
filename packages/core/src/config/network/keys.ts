import type { AllowEntry } from '../types.ts';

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
