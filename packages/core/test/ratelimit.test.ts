import { describe, expect, it } from 'vitest';
import {
  checkRateLimits,
  compileRateLimits,
  MemoryStore,
  normalizeRequest,
  rollWindow,
  slidingCount,
} from '../src/index.ts';

describe('sliding window', () => {
  it('weights the previous window by the time left in it', () => {
    expect(slidingCount({ windowStart: 1000, current: 2, previous: 10 }, 1000, 1250)).toBe(9.5);
    expect(slidingCount({ windowStart: 1000, current: 2, previous: 10 }, 1000, 2000)).toBe(2);
  });

  it('rolls windows', () => {
    const c = { windowStart: 0, current: 5, previous: 1 };
    expect(rollWindow(c, 100, 50)).toBe(c);
    expect(rollWindow(c, 100, 150)).toEqual({ windowStart: 100, current: 0, previous: 5 });
    expect(rollWindow(c, 100, 250)).toEqual({ windowStart: 200, current: 0, previous: 0 });
  });
});

describe('MemoryStore', () => {
  it('counts hits and peeks without counting', () => {
    const store = new MemoryStore();
    store.hit('k', 1000, 10);
    expect(store.hit('k', 1000, 20).current).toBe(2);
    expect(store.peek('k', 1000, 1500)).toEqual({ windowStart: 1000, current: 0, previous: 2 });
    expect(store.peek('other', 1000, 1500).current).toBe(0);
    store.reset('k');
    expect(store.peek('k', 1000, 30).current).toBe(0);
    store.hit('k', 1000, 10);
    store.close();
    expect(store.entries.size).toBe(0);
  });

  it('evicts the least recently used key', () => {
    const store = new MemoryStore({ maxKeys: 2 });
    store.hit('a', 1000, 0);
    store.hit('b', 1000, 0);
    store.hit('a', 1000, 1);
    store.hit('c', 1000, 2);
    expect([...store.entries.keys()]).toEqual(['a', 'c']);
  });
});

describe('checkRateLimits', () => {
  const limits = compileRateLimits([
    { id: 'login', path: '/login', methods: ['POST'], limit: 2, windowMs: 60_000 },
  ]);
  const post = normalizeRequest({ method: 'POST', url: '/login' });

  it('flags the request past the limit, per address', async () => {
    const store = new MemoryStore();
    expect(await checkRateLimits(limits, store, post, '1.1.1.1', 0)).toBeUndefined();
    expect(await checkRateLimits(limits, store, post, '1.1.1.1', 1)).toBeUndefined();
    expect(await checkRateLimits(limits, store, post, '1.1.1.1', 2)).toMatchObject({
      id: 'login',
      count: 3,
    });
    expect(await checkRateLimits(limits, store, post, '2.2.2.2', 3)).toBeUndefined();
  });

  it('skips other paths, other methods and unknown clients', async () => {
    const store = new MemoryStore();
    const get = normalizeRequest({ method: 'GET', url: '/login' });
    for (let i = 0; i < 5; i++) {
      expect(await checkRateLimits(limits, store, get, '1.1.1.1', i)).toBeUndefined();
      expect(await checkRateLimits(limits, store, post, undefined, i)).toBeUndefined();
    }
    expect(store.entries.size).toBe(0);
  });
});
