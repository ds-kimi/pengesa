import type { RateLimitStore } from '@pengesa/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardRoute, register } from '../src/index.ts';

const errors: unknown[] = [];

beforeAll(() => {
  register(
    { mode: 'block', trustProxy: true },
    {
      log: false,
      hooks: { dispatch: false, childProcess: false, outbound: false, fs: false },
      sinks: [],
      onError: (error) => void errors.push(error),
    },
  );
});
beforeEach(() => {
  errors.length = 0;
});

const signIn = (ip: string): Request =>
  new Request('http://app.test/sign-in', {
    method: 'POST',
    headers: { host: 'app.test', 'x-forwarded-for': ip },
  });
const refused = async () => new Response('no', { status: 401 });

it.each(['all', 'failures'] as const)(
  'counts an IPv6 client by its /64, counting %s',
  async (count) => {
    const route = guardRoute(refused, { rateLimit: { limit: 1, window: '1m', count } });
    const from = async (ip: string) => ((await route(signIn(ip), {})) as Response).status;
    expect(await from('2001:db8:1:2::1')).toBe(401);
    expect(await from('2001:db8:1:2::ffff')).toBe(429);
    expect(await from('2001:db8:1:3::1')).toBe(401);
  },
);

describe('a store that never answers', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each(['all', 'failures'] as const)('does not hold the call, counting %s', async (count) => {
    const never = () => new Promise<never>(() => {});
    const store: RateLimitStore = { hit: never, peek: never, reset: never, close: never };
    const route = guardRoute(refused, { rateLimit: { limit: 1, window: '1m', store, count } });
    const answer = vi.fn();
    void (route(signIn('192.0.2.1'), {}) as Promise<Response>).then((res) => answer(res.status));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(answer).toHaveBeenCalledWith(401);
    expect(errors[0]).toMatchObject({ code: 'PENGESA_STORE' });
  });
});
