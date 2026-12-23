import { touch } from './lru.ts';
import { type RateLimitStore, rollWindow, type WindowCounts, windowStartOf } from './store.ts';

export interface MemoryStoreOptions {
  /** Most keys kept; the least recently used goes first. Default 50,000. */
  maxKeys?: number;
}

/**
 * In-process store. Honest about its limits: each instance (each serverless
 * function, each container) counts on its own. Memory is bounded by
 * `maxKeys`, so a flood of distinct addresses cannot grow it without end.
 */
export class MemoryStore implements RateLimitStore {
  readonly entries: Map<string, WindowCounts> = new Map();
  readonly #maxKeys: number;

  constructor(options: MemoryStoreOptions = {}) {
    this.#maxKeys = options.maxKeys ?? 50_000;
  }

  hit(key: string, windowMs: number, now: number, times = 1): WindowCounts {
    const prev = this.entries.get(key) ?? {
      windowStart: windowStartOf(now, windowMs),
      current: 0,
      previous: 0,
    };
    const rolled = rollWindow(prev, windowMs, now);
    const counts = { ...rolled, current: rolled.current + times };
    touch(this.entries, key, counts, this.#maxKeys);
    return { ...counts };
  }

  peek(key: string, windowMs: number, now: number): WindowCounts {
    const prev = this.entries.get(key);
    if (!prev) return { windowStart: windowStartOf(now, windowMs), current: 0, previous: 0 };
    return { ...rollWindow(prev, windowMs, now) };
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  close(): void {
    this.entries.clear();
  }
}
