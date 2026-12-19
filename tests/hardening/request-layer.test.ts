import { describe, expect, it } from 'vitest';
import {
  createEngine,
  type PengesaConfig,
  type RequestLike,
} from '../../packages/core/src/index.ts';
import { defaultRules } from '../../packages/rules/src/index.ts';

// Round 5, against the request layer: rate limits, the deny and allow
// lists, the client address and the time budget.

function engineFor(config: PengesaConfig) {
  return createEngine(
    { mode: 'block', ...config },
    { env: {}, rules: defaultRules, sinks: [], onError: () => {} },
  );
}

const LOGIN: PengesaConfig = {
  rateLimits: [{ id: 'login', path: '/login', limit: 3, window: '1m' }],
};

/** Sends `count` requests made by `make` and says whether the last one was blocked. */
async function flood(config: PengesaConfig, make: (i: number) => RequestLike, count = 8) {
  const engine = engineFor(config);
  let action = 'allow';
  for (let i = 0; i < count; i++) action = (await engine.inspect(make(i))).action;
  return action;
}

const from = (socketIp: string, url = '/login', headers: Record<string, string> = {}) => ({
  method: 'POST',
  url,
  socketIp,
  headers,
});

describe('round 5: request layer', () => {
  it.each([
    ['prod-x-068', '/LOGIN', 'the path in another case, for a router that ignores case'],
    ['prod-x-069', '/login/', 'a trailing slash'],
    ['prod-x-070', '//login', 'a doubled slash'],
    ['prod-x-071', '/x/../login', 'a dot segment'],
    ['prod-x-072', '/%6cogin', 'a percent-encoded letter'],
    ['prod-x-073', '/login?attempt=', 'a different query each time'],
  ])('%s rate limit, %s: %s', async (_id, path) => {
    expect(
      await flood(LOGIN, (i) => from('203.0.113.9', `${path}${path.endsWith('=') ? i : ''}`)),
    ).toBe('block');
  });

  it('prod-x-074 rate limit: a new X-Forwarded-For on every request, proxy not trusted', async () => {
    const forged = (i: number) =>
      from('203.0.113.9', '/login', { 'x-forwarded-for': `198.51.100.${i}` });
    expect(await flood(LOGIN, forged)).toBe('block');
  });

  it('prod-x-075 rate limit: X-Real-IP, Forwarded, CF-Connecting-IP and True-Client-IP forged', async () => {
    const forged = (i: number) =>
      from('203.0.113.9', '/login', {
        'x-real-ip': `198.51.100.${i}`,
        forwarded: `for=198.51.100.${i}`,
        'cf-connecting-ip': `198.51.100.${i}`,
        'true-client-ip': `198.51.100.${i}`,
      });
    expect(await flood(LOGIN, forged)).toBe('block');
  });

  it('prod-x-076 rate limit: one trusted proxy, a forged address put before the real one', async () => {
    const config = { ...LOGIN, trustProxy: 1 };
    const forged = (i: number) =>
      from('10.0.0.1', '/login', { 'x-forwarded-for': `198.51.100.${i}, 203.0.113.9` });
    expect(await flood(config, forged)).toBe('block');
  });

  it('prod-x-077 rate limit: a client that walks through its own IPv6 /64', async () => {
    expect(await flood(LOGIN, (i) => from(`2001:db8:1:2::${(i + 1).toString(16)}`))).toBe('block');
    // Another network is another client.
    expect(await flood(LOGIN, (i) => from(`2001:db8:${i + 1}::1`))).toBe('allow');
  });

  it('prod-x-078 deny list: the denied address arriving as IPv4-mapped IPv6', async () => {
    const engine = engineFor({ deny: { ips: ['203.0.113.0/24'] } });
    expect((await engine.inspect(from('::ffff:203.0.113.9', '/'))).action).toBe('block');
  });

  it.each([
    ['prod-x-079', '/public/..%2f.env'],
    ['prod-x-080', '/public/%2e%2e/.env'],
    ['prod-x-081', '/public\\..\\.env'],
    ['prod-x-082', '/public/%252e%252e/.env'],
  ])('%s allow list: %s does not pass as /public/**', async (_id, url) => {
    const engine = engineFor({
      allow: [{ path: '/public/**' }],
      rules: { 'probe.dotenv': 'block' },
    });
    expect((await engine.inspect({ method: 'GET', url, socketIp: '203.0.113.9' })).action).toBe(
      'block',
    );
  });

  it('prod-x-083 time budget: a request padded to the size Node accepts still meets every rule', async () => {
    const engine = engineFor({ rules: { 'probe.dotenv': 'block' } });
    const padding = Array.from(
      { length: 400 },
      (_, i) => `p${i}=%25252e%2526%2523x27%253B${i}`,
    ).join('&');
    const url = `/.env?${padding}`.slice(0, 15_000);
    const headers = { cookie: 'a=%2527; '.repeat(100), 'user-agent': '\\u0027'.repeat(60) };
    const decision = await engine.inspect({ method: 'GET', url, headers, socketIp: '203.0.113.9' });
    expect(decision.timedOut).toBeUndefined();
    expect(decision.action).toBe('block');
  });
});
