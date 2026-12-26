import { describe, expect, it } from 'vitest';
import {
  batchSink,
  createEngine,
  type PengesaConfig,
  type RateLimitStore,
  type Rule,
  redactValue,
  resolveConfig,
  type WindowCounts,
} from '../src/index.ts';

// What must stay true when a store is down, a path is written oddly or an
// error reporter throws.

const rule: Rule = {
  id: 'test.q',
  level: 'stable',
  phase: 'request',
  description: 'q is bad',
  check: (request) => (request.rawQuery === 'bad' ? { reason: 'bad' } : null),
};
const quiet = { sinks: [], env: {}, onError: () => {}, rules: [rule] };
const ask = (config: PengesaConfig, url: string, more: object = {}, options: object = {}) =>
  createEngine({ mode: 'block', ...config }, { ...quiet, ...options }).inspect({
    method: 'GET',
    url,
    socketIp: '203.0.113.5',
    ...more,
  });
const store = (hit: () => Promise<WindowCounts>): RateLimitStore => ({
  hit,
  peek: hit,
  reset: () => {},
  close: () => {},
});
const LIMIT = { id: 'all', limit: 5, window: '1m' };

describe('a shared store', () => {
  const down = { store: store(() => Promise.reject(new Error('down'))) };

  it('that is down takes neither the deny list nor the rules with it', async () => {
    const denied = { deny: { ips: ['203.0.113.5'] }, rateLimits: [LIMIT] };
    expect((await ask(denied, '/', {}, down)).blockedBy?.ruleId).toBe('ip.deny');
    expect((await ask({ rateLimits: [LIMIT] }, '/?bad', {}, down)).blockedBy?.ruleId).toBe(
      'test.q',
    );
    const { action, error } = await ask({ rateLimits: [LIMIT] }, '/', {}, down);
    expect({ action, error }).toEqual({ action: 'allow', error: 'down' });
  });

  it('that is slow does not use up the time of the rules', async () => {
    const answer = { windowStart: 0, current: 1, previous: 0 };
    const slow = () => new Promise<WindowCounts>((resolve) => setTimeout(resolve, 60, answer));
    const decision = await ask({ rateLimits: [LIMIT] }, '/?bad', {}, { store: store(slow) });
    expect(decision.blockedBy?.ruleId).toBe('test.q');
  });
});

describe('paths a router reads in another way', () => {
  it('opens a path only when every reading is on the allow list', async () => {
    const allow = [{ path: '/health/**' }];
    for (const path of ['/users/..%2F..%2Fhealth', '/users/../health', '/users;/../health/x'])
      expect({ path, action: (await ask({ allow }, `${path}?bad`)).action }).toEqual({
        path,
        action: 'block',
      });
    expect((await ask({ allow }, '/health/caf%C3%A9?bad')).action).toBe('allow');
  });

  it('guards a path in any reading', async () => {
    const restrict = [{ path: '/admin/*', ips: ['10.0.0.0/8'] }];
    for (const path of ['/admin/a%2Fb', '/admin/%2e%2e', '/admin/a;x=1/b', '/admin/a/'])
      expect({ path, by: (await ask({ restrict }, path)).blockedBy?.ruleId }).toEqual({
        path,
        by: 'ip.restrict',
      });
    expect((await ask({ restrict }, '/public/a%2Fb')).action).toBe('allow');
  });

  it('counts an encoded slash and a HEAD request under the limit of the route', async () => {
    const rateLimits = [{ ...LIMIT, path: '/orders/*/refund', methods: ['GET'], limit: 1 }];
    const engine = createEngine({ mode: 'block', rateLimits }, quiet);
    const send = (method: string, url: string) =>
      engine.inspect({ method, url, socketIp: '203.0.113.5' });
    expect((await send('GET', '/orders/7/refund')).action).toBe('allow');
    expect((await send('GET', '/orders/7%2Fx/refund')).action).toBe('block');
    expect((await send('HEAD', '/orders/7/refund')).action).toBe('block');
    expect((await send('POST', '/orders/7/refund')).action).toBe('allow');
  });
});

it('skips the user checks for an address on the allow list', async () => {
  const config = {
    mode: 'block',
    allow: [{ ip: '203.0.113.5' }],
    deny: { users: ['u1'] },
  } as const;
  const request = { method: 'GET', url: '/', socketIp: '203.0.113.5' };
  expect((await createEngine(config, quiet).inspectUser(request, 'u1')).action).toBe('allow');
});

it('refuses the whole network of an IPv6 client that ran a wave', async () => {
  const probe: Rule = {
    ...rule,
    id: 'probe.test',
    level: 'preview',
    check: () => ({ reason: 'p' }),
  };
  const config: PengesaConfig = { rules: { 'wave.scan': 'block' }, waves: { block: '10m' } };
  const engine = createEngine({ mode: 'block', ...config }, { ...quiet, rules: [probe] });
  const from = (i: number) =>
    engine.inspect({ method: 'GET', url: `/p${i}`, socketIp: `2001:db8::${(i + 1).toString(16)}` });
  for (let i = 0; i < 15; i++) await from(i);
  expect((await from(99)).blockedBy?.ruleId).toBe('wave.scan');
});

it('survives an error reporter that throws', async () => {
  const onError = () => {
    throw new Error('reporter');
  };
  const fail = () => Promise.reject(new Error('send'));
  const sink = batchSink('x', fail, { onError });
  sink.write({} as never);
  await expect(sink.flush()).resolves.toBeUndefined();
  const failures = [{ ...LIMIT, count: 'failures' as const }];
  const engine = createEngine(
    { rateLimits: failures },
    { ...quiet, store: store(fail), countsFailures: true, onError },
  );
  const request = { method: 'GET', url: '/', socketIp: '203.0.113.5' };
  await expect(engine.countFailure(request)).resolves.toBeUndefined();
});

it('does not count a failure that allow takes out of the rate limits', async () => {
  const failures = [{ ...LIMIT, limit: 3, count: 'failures' as const }];
  const engine = createEngine(
    {
      mode: 'block',
      rateLimits: failures,
      allow: [{ path: '/assets/**', rules: ['ratelimit'] }],
    },
    { ...quiet, countsFailures: true },
  );
  const get = (url: string) => ({ method: 'GET', url, socketIp: '203.0.113.5' });
  for (let i = 0; i < 5; i++) await engine.countFailure(get('/assets/gone.png'));
  expect((await engine.inspect(get('/login'))).action).toBe('allow');
  for (let i = 0; i < 3; i++) await engine.countFailure(get('/login'));
  expect((await engine.inspect(get('/login'))).action).toBe('block');
});

it('masks a credential inside a body logged as one value', () => {
  expect(redactValue('body', '', '{"user":"ann","password":"hunt \\"er2","q":"<x>"}')).toBe(
    '{"user":"ann","password":[redacted],"q":"<x>"}',
  );
  expect(redactValue('body', '', 'q=1&api_key=abc&z=2')).toBe('q=1&api_key=[redacted]&z=2');
  expect(redactValue('body', '', `password=${'x'.repeat(9_000)}`)).not.toContain('xx');
  expect(redactValue('query', 'q', "a' OR 1=1 --")).toBe("a' OR 1=1 --");
});

it('warns of a misspelt key that widens an allow entry', () => {
  const allow = [{ path: '/hook', rule: ['sqli.sink'] } as never, { path: '/a', rules: ['x.y'] }];
  const { warnings } = resolveConfig({ allow }, {});
  expect(warnings).toEqual([expect.stringContaining('unknown key "rule"')]);
  expect(warnings[0]).toContain('every rule on /hook');
});
