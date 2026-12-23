import type { RateLimitStore, WindowCounts } from '../../ratelimit/store.ts';
import { countsOf, DEFAULT_PREFIX, ttlOf, windowFields } from '../fields.ts';
import { pipeline, type UpstashStoreOptions } from './pipeline.ts';

/**
 * Rate-limit counters in Upstash Redis over its REST API, for runtimes that
 * cannot hold a TCP connection (Workers, Vercel Edge). Same layout as
 * `RedisStore`, one HTTP request per hit. If Upstash fails, the request is
 * allowed and the error reported (fail open).
 */
export class UpstashStore implements RateLimitStore {
  readonly #options: UpstashStoreOptions;

  constructor(options: UpstashStoreOptions) {
    this.#options = options;
  }

  async hit(key: string, windowMs: number, now: number, times = 1): Promise<WindowCounts> {
    const name = (this.#options.prefix ?? DEFAULT_PREFIX) + key;
    const f = windowFields(now, windowMs);
    // Renewing the expiry and dropping the stale field on every hit costs
    // nothing here: the pipeline is one request whatever its length.
    const [current, previous] = await pipeline(this.#options, [
      ['HINCRBY', name, f.current, times],
      ['HGET', name, f.previous],
      ['PEXPIRE', name, ttlOf(windowMs)],
      ['HDEL', name, f.stale],
    ]);
    return countsOf(f.start, current, previous);
  }

  async peek(key: string, windowMs: number, now: number): Promise<WindowCounts> {
    const name = (this.#options.prefix ?? DEFAULT_PREFIX) + key;
    const f = windowFields(now, windowMs);
    const [current, previous] = await pipeline(this.#options, [
      ['HGET', name, f.current],
      ['HGET', name, f.previous],
    ]);
    return countsOf(f.start, current, previous);
  }

  async reset(key: string): Promise<void> {
    await pipeline(this.#options, [['DEL', (this.#options.prefix ?? DEFAULT_PREFIX) + key]]);
  }

  /** Nothing to release: every call is its own HTTP request. */
  close(): void {}
}
