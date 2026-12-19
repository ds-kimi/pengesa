import { type WindowCounts, windowStartOf } from '../ratelimit/store.ts';

// Shared stores keep one hash per key with one field per fixed window,
// named by the window's start. Two fields are read; the one before them is
// deleted when a window opens, so a key that is hit forever stays small.

export interface WindowFields {
  start: number;
  current: string;
  previous: string;
  stale: string;
}

export function windowFields(now: number, windowMs: number): WindowFields {
  const start = windowStartOf(now, windowMs);
  return {
    start,
    current: String(start),
    previous: String(start - windowMs),
    stale: String(start - 2 * windowMs),
  };
}

/** Counts from the raw replies, whatever type the client gave them. */
export function countsOf(start: number, current: unknown, previous: unknown): WindowCounts {
  return {
    windowStart: start,
    current: Number(current ?? 0) || 0,
    previous: Number(previous ?? 0) || 0,
  };
}

/**
 * How long a key lives after its window opened: long enough to serve as the
 * previous window of the next one, then it expires on its own.
 */
export function ttlOf(windowMs: number): number {
  return 2 * windowMs;
}

export const DEFAULT_PREFIX = 'pengesa:rl:';

/** Counts stored as JSON (KV), or undefined for a missing or foreign value. */
export function parseCounts(text: string | null): WindowCounts | undefined {
  if (!text) return undefined;
  const value = JSON.parse(text) as Partial<WindowCounts>;
  if (typeof value.windowStart !== 'number') return undefined;
  return {
    windowStart: value.windowStart,
    current: value.current ?? 0,
    previous: value.previous ?? 0,
  };
}
