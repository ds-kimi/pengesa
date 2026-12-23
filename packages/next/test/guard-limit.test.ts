import { beforeAll, beforeEach, expect, it } from 'vitest';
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
