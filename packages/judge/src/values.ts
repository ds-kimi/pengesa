import { parseDuration } from '@pengesa/core';

export interface Reader {
  readonly problems: string[];
  /** A whole number above 0. */
  count(name: string, value: unknown, fallback: number): number;
  /** Milliseconds, from a number or `'5m'`. */
  duration(name: string, value: unknown, fallback: string): number;
}

/** Reads options one by one and collects what is wrong with them. */
export function createReader(): Reader {
  const problems: string[] = [];
  const show = (value: unknown) => JSON.stringify(value) ?? String(value);
  return {
    problems,
    count(name, value, fallback) {
      if (value === undefined) return fallback;
      if (Number.isInteger(value) && (value as number) > 0) return value as number;
      problems.push(`${name} must be a whole number above 0 (got ${show(value)})`);
      return fallback;
    },
    duration(name, value, fallback) {
      const given = value ?? fallback;
      const valid = typeof given === 'string' || typeof given === 'number';
      const ms = valid ? parseDuration(given) : undefined;
      if (ms === undefined)
        problems.push(`${name} must be ms or a duration like "5m" (got ${show(value)})`);
      return ms ?? 0;
    },
  };
}
