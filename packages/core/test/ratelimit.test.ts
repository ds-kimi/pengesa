import { describe, expect, it } from 'vitest';
import {
  checkRateLimits,
  clientKey,
  compileRateLimits,
  countFailures,
  MemoryStore,
  normalizeRequest,
  rollWindow,
  slidingCount,
} from '../src/index.ts';

describe('who is counted', () => {
  it('is an IPv6 /64, and one address where a gateway translates IPv4', () => {
    expect(clientKey('2001:db8::1')).toBe(clientKey('2001:db8::2:3'));
    expect(clientKey('64:ff9b::c000:201')).not.toBe(clientKey('64:ff9b::c000:202'));
    expect(clientKey('64:ff9b:0:0:1::1')).toBe(clientKey('64:ff9b:0:0:1::2'));
  });
});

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
    {
      id: 'login',
      path: '/login',
      methods: ['POST'],
      limit: 2,
      windowMs: 60_000,
      key: 'ip',
      count: 'all',
    },
  ]);
  const post = normalizeRequest({ method: 'POST', url: '/login' });

  it('flags the request past the limit, per address', async () => {
    const store = new MemoryStore();
    expect(await checkRateLimits(limits, store, post, { ip: '1.1.1.1' }, 0)).toBeUndefined();
    expect(await checkRateLimits(limits, store, post, { ip: '1.1.1.1' }, 1)).toBeUndefined();
    expect(await checkRateLimits(limits, store, post, { ip: '1.1.1.1' }, 2)).toMatchObject({
      id: 'login',
      count: 3,
    });
    expect(await checkRateLimits(limits, store, post, { ip: '2.2.2.2' }, 3)).toBeUndefined();
  });

  it('skips other paths, other methods and unknown clients', async () => {
    const store = new MemoryStore();
    const get = normalizeRequest({ method: 'GET', url: '/login' });
    for (let i = 0; i < 5; i++) {
      expect(await checkRateLimits(limits, store, get, { ip: '1.1.1.1' }, i)).toBeUndefined();
      expect(await checkRateLimits(limits, store, post, { ip: undefined }, i)).toBeUndefined();
    }
    expect(store.entries.size).toBe(0);
  });

  it('counts a user key only in the pass that names the user', async () => {
    const byUser = compileRateLimits([
      {
        id: 'u',
        path: undefined,
        methods: undefined,
        limit: 1,
        windowMs: 60_000,
        key: 'user',
        count: 'all',
      },
    ]);
    const store = new MemoryStore();
    for (let i = 0; i < 3; i++)
      expect(await checkRateLimits(byUser, store, post, { ip: '1.1.1.1' }, i)).toBeUndefined();
    expect(
      await checkRateLimits(byUser, store, post, { ip: '1.1.1.1', user: 'a' }, 0),
    ).toBeUndefined();
    expect(
      await checkRateLimits(byUser, store, post, { ip: '9.9.9.9', user: 'a' }, 1),
    ).toMatchObject({ id: 'u' });
    expect(
      await checkRateLimits(byUser, store, post, { ip: '1.1.1.1', user: 'b' }, 2),
    ).toBeUndefined();
  });

  it('counts under a function key, and not at all when it returns undefined or throws', async () => {
    const tenant = (r: { headers: { get(n: string): string | null | undefined } }) =>
      r.headers.get('x-tenant') ?? undefined;
    const limits = compileRateLimits([
      {
        id: 't',
        path: undefined,
        methods: undefined,
        limit: 1,
        windowMs: 60_000,
        key: tenant,
        count: 'all',
      },
      {
        id: 'x',
        path: '/boom',
        methods: undefined,
        limit: 1,
        windowMs: 60_000,
        key: () => {
          throw new Error('x');
        },
        count: 'all',
      },
    ]);
    const store = new MemoryStore();
    const as = (tenantId?: string, url = '/') =>
      normalizeRequest({ method: 'GET', url, headers: tenantId ? { 'x-tenant': tenantId } : {} });
    expect(await checkRateLimits(limits, store, as('acme'), { ip: '1.1.1.1' }, 0)).toBeUndefined();
    expect(await checkRateLimits(limits, store, as('acme'), { ip: '2.2.2.2' }, 1)).toMatchObject({
      id: 't',
    });
    for (let i = 0; i < 3; i++)
      expect(
        await checkRateLimits(limits, store, as(undefined, '/boom'), { ip: '1.1.1.1' }, i),
      ).toBeUndefined();
  });

  it('refuses a failures limit once the counted failures reach it, without counting itself', async () => {
    const login = compileRateLimits([
      {
        id: 'f',
        path: '/login',
        methods: undefined,
        limit: 2,
        windowMs: 60_000,
        key: 'ip',
        count: 'failures',
      },
    ]);
    const store = new MemoryStore();
    const who = { ip: '1.1.1.1' };
    for (let i = 0; i < 4; i++)
      expect(await checkRateLimits(login, store, post, who, i)).toBeUndefined();
    await countFailures(login, store, post, who, 5);
    expect(await checkRateLimits(login, store, post, who, 6)).toBeUndefined();
    await countFailures(login, store, post, who, 7);
    expect(await checkRateLimits(login, store, post, who, 8)).toMatchObject({ id: 'f', limit: 2 });
    expect(await checkRateLimits(login, store, post, { ip: '2.2.2.2' }, 9)).toBeUndefined();
  });
});
