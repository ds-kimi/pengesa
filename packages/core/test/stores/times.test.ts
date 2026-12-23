import { describe, expect, it } from 'vitest';
import { createEngine, type RateLimitStore } from '../../src/index.ts';

const LOGIN = '/api/trpc/auth.login';

describe('a store of your own that ignores `times`', () => {
  const store = (current: (times?: number) => number, later: boolean): RateLimitStore => ({
    hit(_key, _windowMs, now, times) {
      const counts = { current: current(times), previous: 0, windowStart: now };
      return later ? Promise.resolve(counts) : counts;
    },
    peek: (_key, _windowMs, now) => ({ current: 0, previous: 0, windowStart: now }),
    reset() {},
    close() {},
  });

  it.each([true, false])('is reported once, with a promise: %s', async (later) => {
    const errors: unknown[] = [];
    const ask = async (count: (times?: number) => number, url: string) => {
      const engine = createEngine(
        { rateLimits: [{ id: 'login', path: LOGIN, limit: 99, window: '1m' }] },
        { sinks: [], store: store(count, later), onError: (error) => errors.push(error) },
      );
      for (let i = 0; i < 2; i++)
        await engine.inspect({ method: 'GET', url, headers: {}, platformIp: '192.0.2.1' });
    };
    const batch = '/api/trpc/auth.login,auth.login?batch=1';
    await ask(() => 1, LOGIN);
    await ask((times = 1) => times, batch);
    expect(errors).toEqual([]);
    await ask(() => 1, batch);
    expect(errors.map(String)).toEqual([expect.stringContaining('ignores `times`')]);
  });
});
