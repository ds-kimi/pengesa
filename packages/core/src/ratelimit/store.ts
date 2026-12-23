export interface WindowCounts {
  /** Hits in the current fixed window. */
  current: number;
  /** Hits in the window before it. */
  previous: number;
  /** Start of the current fixed window, in ms. */
  windowStart: number;
}

/**
 * Where counters live. The memory store is the default and is per instance;
 * stores for Redis, Upstash or Cloudflare implement the same four methods.
 * Methods may return promises.
 */
export interface RateLimitStore {
  /**
   * Counts `times` hits (one when left out) for `key` at `now` and returns the
   * counts after them. A tRPC batch is several tries in one request.
   */
  hit(
    key: string,
    windowMs: number,
    now: number,
    times?: number,
  ): WindowCounts | Promise<WindowCounts>;
  /** Returns the counts without adding a hit. */
  peek(key: string, windowMs: number, now: number): WindowCounts | Promise<WindowCounts>;
  /** Forgets a key. */
  reset(key: string): void | Promise<void>;
  /** Releases timers and connections. */
  close(): void | Promise<void>;
}

/** Estimated hits in the sliding window ending at `now`. */
export function slidingCount(counts: WindowCounts, windowMs: number, now: number): number {
  const elapsed = Math.min(Math.max(now - counts.windowStart, 0), windowMs);
  return counts.previous * (1 - elapsed / windowMs) + counts.current;
}

/** Start of the fixed window that holds `now`. */
export function windowStartOf(now: number, windowMs: number): number {
  return Math.floor(now / windowMs) * windowMs;
}

/** Moves `counts` to the window holding `now`; the old current becomes previous. */
export function rollWindow(counts: WindowCounts, windowMs: number, now: number): WindowCounts {
  const start = windowStartOf(now, windowMs);
  if (counts.windowStart === start) return counts;
  const adjacent = start - counts.windowStart === windowMs;
  return { windowStart: start, current: 0, previous: adjacent ? counts.current : 0 };
}

/**
 * Milliseconds until the sliding count for `counts` falls to `limit`. When
 * the current window alone is over, the wait runs into the next window,
 * where the current count becomes the decaying previous one.
 */
export function msUntilFree(
  counts: WindowCounts,
  windowMs: number,
  limit: number,
  now: number,
): number {
  const elapsed = Math.min(Math.max(now - counts.windowStart, 0), windowMs);
  const left = windowMs - elapsed;
  if (counts.current > limit) return left + windowMs * (1 - limit / counts.current);
  if (counts.previous <= 0) return 0;
  return Math.max(0, left - (windowMs * (limit - counts.current)) / counts.previous);
}
