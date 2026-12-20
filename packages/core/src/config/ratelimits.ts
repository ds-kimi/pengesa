import { checkPathPattern } from '../request/paths.ts';
import type { RateLimitKey, ResolvedRateLimit } from './types.ts';
import { isObject, isStringList, parseDuration, show } from './values.ts';

const LIMIT_ID = /^[a-zA-Z0-9._-]{1,64}$/;

function idProblem(id: unknown, ids: Set<string>): string | undefined {
  if (typeof id !== 'string' || !LIMIT_ID.test(id)) {
    return `id must be 1 to 64 letters, digits, ".", "_" or "-" (got ${show(id)})`;
  }
  if (ids.has(id)) return `id "${id}" is used twice`;
  ids.add(id);
  return undefined;
}

function entryProblems(entry: Record<string, unknown>, ids: Set<string>): string[] {
  const { id, path, methods, limit, window, key, count } = entry;
  const out: string[] = [];
  const badId = idProblem(id, ids);
  if (badId) out.push(badId);
  const pathError = typeof path === 'string' ? checkPathPattern(path) : 'must be a string';
  if (path !== undefined && pathError) out.push(`path ${pathError} (got ${show(path)})`);
  if (methods !== undefined && !isStringList(methods))
    out.push('methods must be a list of HTTP methods');
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1) {
    out.push(`limit must be a whole number of requests, at least 1 (got ${show(limit)})`);
  }
  if (windowOf(window) === undefined) {
    out.push(`window must be milliseconds or a duration like "1m" (got ${show(window)})`);
  }
  if (key !== undefined && key !== 'ip' && key !== 'user' && typeof key !== 'function')
    out.push(`key must be "ip", "user" or a function (got ${show(key)})`);
  if (count !== undefined && count !== 'all' && count !== 'failures')
    out.push(`count must be "all" or "failures" (got ${show(count)})`);
  return out;
}

function windowOf(window: unknown): number | undefined {
  return typeof window === 'number' || typeof window === 'string'
    ? parseDuration(window)
    : undefined;
}

export function readRateLimits(raw: unknown, problems: string[]): ResolvedRateLimit[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    problems.push('rateLimits must be a list');
    return [];
  }
  const ids = new Set<string>();
  const out: ResolvedRateLimit[] = [];
  for (const [i, entry] of raw.entries() as IterableIterator<[number, unknown]>) {
    const where = `rateLimits[${i}]`;
    if (!isObject(entry)) {
      problems.push(`${where} must be an object`);
      continue;
    }
    const found = entryProblems(entry, ids);
    problems.push(...found.map((p) => `${where}.${p}`));
    if (found.length) continue;
    out.push({
      id: entry.id as string,
      path: entry.path as string | undefined,
      methods: (entry.methods as string[] | undefined)?.map((m) => m.toUpperCase()),
      limit: entry.limit as number,
      windowMs: windowOf(entry.window) as number,
      key: (entry.key as RateLimitKey | undefined) ?? 'ip',
      count: entry.count === 'failures' ? 'failures' : 'all',
    });
  }
  return out;
}
