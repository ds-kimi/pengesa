import type { AllowEntry, ResolvedConfig } from '../types.ts';
import { isObject } from '../values.ts';

const EVERY_PATH = /^\/?\*\*$/;
const EVERY_ADDRESS = /\/0+$/;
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
    if (!EVERY_ADDRESS.test(entry.ip ?? '/0') || !EVERY_PATH.test(entry.path ?? '**')) return [];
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

const LIMIT_KEYS = ['id', 'path', 'methods', 'limit', 'window', 'key', 'count'];

/** Warnings for keys of a rate limit or of `body` that mean nothing: `paths` limits every path. */
export function settingKeyWarnings(raw: Record<string, unknown>): string[] {
  const strange = (value: unknown, known: string[]) =>
    isObject(value) ? Object.keys(value).filter((key) => !known.includes(key)) : [];
  const limits = Array.isArray(raw.rateLimits) ? raw.rateLimits : [];
  return [
    ...limits.flatMap((entry: Record<string, unknown>, i) =>
      strange(entry, LIMIT_KEYS).map(
        (key) =>
          `rateLimits[${i}] has an unknown key "${key}", which is ignored: it counts ${entry.path === undefined ? 'every path' : entry.path}.`,
      ),
    ),
    ...strange(raw.body, ['maxBytes']).map(
      (key) => `body has an unknown key "${key}", which is ignored. The size is maxBytes.`,
    ),
  ];
}

/** Signs of a route parameter, a query or a regular expression, which a pattern does not know. */
const NOT_A_PATH = /^:|^\[.*\]$|^\{.*\}$|[?#()]/;

/** Warnings for paths written as a router writes them: no request ever matches one. */
export function patternWarnings(
  config: Pick<ResolvedConfig, 'allow' | 'restrict' | 'rateLimits'>,
): string[] {
  return (['allow', 'restrict', 'rateLimits'] as const).flatMap((list) =>
    config[list].flatMap(({ path }, i) => {
      const odd = path?.split('/').find((segment) => NOT_A_PATH.test(segment));
      if (odd === undefined) return [];
      return `${list}[${i}].path "${path}" matches no request: "${odd}" is taken as written. "*" stands for one segment, "**" at the end for the rest.`;
    }),
  );
}
