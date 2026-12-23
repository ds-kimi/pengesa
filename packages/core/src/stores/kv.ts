import type { RateLimitStore, WindowCounts } from '../ratelimit/store.ts';
import { rollWindow, windowStartOf } from '../ratelimit/store.ts';
import { DEFAULT_PREFIX, parseCounts, ttlOf } from './fields.ts';

/** The part of a Cloudflare KV namespace binding the store uses. */
export interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface KvStoreOptions {
  /** Prefix of every key pengesa writes. Default `pengesa:rl:`. */
  prefix?: string;
}

// KV refuses an expiry shorter than 60 seconds.
const MIN_TTL_S = 60;

/**
 * Rate-limit counters in Cloudflare Workers KV. Best effort, and said so:
 * KV has no atomic increment, so two hits read at the same moment count as
 * one, and a write can take up to a minute to reach other locations. It
 * slows a client down; it is not an exact limit. For exact counts across
 * instances use `UpstashStore` or `RedisStore`.
 */
export class KvStore implements RateLimitStore {
  readonly #kv: KvNamespaceLike;
  readonly #prefix: string;

  constructor(namespace: KvNamespaceLike, options: KvStoreOptions = {}) {
    this.#kv = namespace;
    this.#prefix = options.prefix ?? DEFAULT_PREFIX;
  }

  async hit(key: string, windowMs: number, now: number, times = 1): Promise<WindowCounts> {
    const rolled = await this.peek(key, windowMs, now);
    const counts = { ...rolled, current: rolled.current + times };
    const expirationTtl = Math.max(MIN_TTL_S, Math.ceil(ttlOf(windowMs) / 1000));
    await this.#kv.put(this.#prefix + key, JSON.stringify(counts), { expirationTtl });
    return counts;
  }

  async peek(key: string, windowMs: number, now: number): Promise<WindowCounts> {
    const stored = parseCounts(await this.#kv.get(this.#prefix + key));
    if (!stored) return { windowStart: windowStartOf(now, windowMs), current: 0, previous: 0 };
    return rollWindow(stored, windowMs, now);
  }

  async reset(key: string): Promise<void> {
    await this.#kv.delete(this.#prefix + key);
  }

  /** Nothing to release: the binding belongs to the Worker. */
  close(): void {}
}
