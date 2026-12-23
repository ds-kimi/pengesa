import type { RateLimitStore, WindowCounts } from '../../ratelimit/store.ts';
import { countsOf, DEFAULT_PREFIX, ttlOf, windowFields } from '../fields.ts';
import { commandsOf, type RedisClient, type RedisCommands } from './client.ts';

export interface RedisStoreOptions {
  /** Prefix of every key pengesa writes. Default `pengesa:rl:`. */
  prefix?: string;
}

/**
 * Rate-limit counters in Redis, shared by every instance that uses the same
 * server. Pass a connected ioredis or node-redis client; it stays yours to
 * close. Each hit is one round trip of two commands that the client can
 * pipeline (`HINCRBY` is atomic, so concurrent instances never lose a hit),
 * plus one more when a window opens. If Redis fails, the request is allowed
 * and the error reported (fail open).
 */
export class RedisStore implements RateLimitStore {
  readonly #redis: RedisCommands;
  readonly #prefix: string;

  constructor(client: RedisClient, options: RedisStoreOptions = {}) {
    this.#redis = commandsOf(client);
    this.#prefix = options.prefix ?? DEFAULT_PREFIX;
  }

  async hit(key: string, windowMs: number, now: number, times = 1): Promise<WindowCounts> {
    const name = this.#prefix + key;
    const fields = windowFields(now, windowMs);
    const [current, previous] = await Promise.all([
      this.#redis.hincrby(name, fields.current, times),
      this.#redis.hget(name, fields.previous),
    ]);
    // First hit of a window: renew the expiry and drop the field that no
    // window reads any more.
    if (Number(current) === times)
      await Promise.all([
        this.#redis.pexpire(name, ttlOf(windowMs)),
        this.#redis.hdel(name, fields.stale),
      ]);
    return countsOf(fields.start, current, previous);
  }

  async peek(key: string, windowMs: number, now: number): Promise<WindowCounts> {
    const name = this.#prefix + key;
    const fields = windowFields(now, windowMs);
    const [current, previous] = await Promise.all([
      this.#redis.hget(name, fields.current),
      this.#redis.hget(name, fields.previous),
    ]);
    return countsOf(fields.start, current, previous);
  }

  async reset(key: string): Promise<void> {
    await this.#redis.del(this.#prefix + key);
  }

  /** Does nothing: the client was given by the application, which closes it. */
  close(): void {}
}
