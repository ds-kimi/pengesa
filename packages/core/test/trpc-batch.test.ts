import { describe, expect, it } from 'vitest';
import { compileAllow, createEngine, defineDetector, normalizeRequest } from '../src/index.ts';

// tRPC runs every name of `/api/trpc/user.me,auth.login?batch=1`. What is set
// on `/api/trpc/auth.login` holds for each of them.

const LOGIN = '/api/trpc/auth.login';
const BATCHES = [
  '/api/trpc/user.me,auth.login?batch=1',
  '/api/trpc/auth.login,user.me?batch=1',
  '/api/trpc/user.me%2Cauth.login?batch=1',
  '/api/trpc/user.me%252cauth.login?batch=1',
  '/api/trpc/user.me,auth%2Elogin?batch=1',
  '/api/trpc/user.me,AUTH.login?x=1&batch=1&batch=1',
  '/api/trpc/user.me,auth.login?%62atch=%31&batch=0',
  '/api/trpc/user.me,auth.login/?batch=1',
  '/api/trpc/x/y,auth.login?batch=1',
  '/api/trpc/x%2Fy,auth.login?batch=1',
  '/api/trpc/auth.login,x/y?batch=1',
  '/api/trpc/x,y/auth.login,z?batch=1',
  '/a,b/../api/trpc/x,auth.login?batch=1',
  '/api/trpc/,,auth.login?batch=1',
  // tRPC 10 asks for a text, whatever it says, and Express 4 makes one of the last four.
  '/api/trpc/user.me,auth.login?batch=true',
  '/api/trpc/user.me,auth.login?batch=0',
  '/api/trpc/user.me,auth.login?batch&batch',
  '/api/trpc/user.me,auth.login?batch[]=1',
  '/api/trpc/user.me,auth.login?batch[a]=1',
  '/api/trpc/user.me,auth.login?[batch]=1',
  '/api/trpc/user.me,auth.login?%5Bbatch%5D%5Bb%5D=',
];
const ORDINARY = [
  '/api/trpc/user.me,auth.login',
  '/api/trpc/user.me,auth.login?batches=1&a[batch]=1&x=batch',
  '/api/trpc/user.me?batch=1',
  '/api/trpc/user.me,user.name?batch=1',
  '/files/a,b.txt',
];

const get = (url: string) => ({ method: 'GET', url, headers: {}, platformIp: '192.0.2.1' });

function engineWith(config: Parameters<typeof createEngine>[0]) {
  const engine = createEngine({ mode: 'block', ...config }, { sinks: [], now: () => 0 });
  return async (url: string) => (await engine.inspect(get(url))).blockedBy?.ruleId;
}

describe('a call of a tRPC batch', () => {
  it.each(BATCHES)('is held by `restrict`: %s', async (url) => {
    const ask = engineWith({ restrict: [{ path: LOGIN, ips: ['10.0.0.0/8'] }] });
    expect(await ask(url)).toBe('ip.restrict');
  });

  it.each(BATCHES)('is counted by a rate limit: %s', async (url) => {
    const ask = engineWith({ rateLimits: [{ id: 'login', path: LOGIN, limit: 2, window: '1m' }] });
    expect([await ask(url), await ask(url), await ask(url)]).toEqual([
      undefined,
      undefined,
      'ratelimit',
    ]);
  });

  it.each(BATCHES)('is seen by a detector: %s', async (url) => {
    const detector = defineDetector({
      id: 'app.login',
      on: 'request',
      why: 'the login is watched',
      routes: [`GET ${LOGIN}`],
      check: () => ({ reason: 'login' }),
    });
    const engine = createEngine(
      { mode: 'block', rules: { 'app.login': 'block' } },
      { sinks: [], detectors: [detector] },
    );
    expect((await engine.inspect(get(url))).blockedBy?.ruleId).toBe('app.login');
  });

  it('leaves every other address as it was', async () => {
    for (const url of ORDINARY) {
      const ask = engineWith({
        restrict: [{ path: LOGIN, ips: ['10.0.0.0/8'] }],
        rateLimits: [{ id: 'login', path: LOGIN, limit: 1, window: '1m' }],
      });
      expect([url, await ask(url), await ask(url)]).toEqual([url, undefined, undefined]);
    }
  });

  it('is no request for a page with the name of the procedure', async () => {
    const restrict = ['/admin/**', '/api/admin'].map((path) => ({ path, ips: ['10.0.0.0/8'] }));
    const ask = engineWith({ restrict });
    expect(await ask('/api/trpc/user.me,admin?batch=1')).toBeUndefined();
  });
});

// What docs/limits.md says stays open.
it.each([
  ['/rpc/auth.login', '/rpc/x/y,auth.login?batch=1'],
  ['/rpc/auth.login', '/rpc/x/auth.login'],
  [LOGIN, '/zzz/zzzz/auth.login'],
])('what is set on %s does not see %s', async (path, url) => {
  const ask = engineWith({ restrict: [{ path, ips: ['10.0.0.0/8'] }] });
  expect(await ask(url)).toBeUndefined();
});

// `path.lastIndexOf('/')` is all the Express adapter of tRPC 11 looks at.
describe('a name in front of a call that is no batch', () => {
  const HIDDEN = [
    '/api/trpc/x/auth.login',
    '/api/trpc/x/y/auth.login/',
    '/api/%74rpc/x/auth%2Elogin',
    '/api/trpc/x,y/auth.login',
  ];

  it.each(HIDDEN)('hides nothing from `restrict` and a limit: %s', async (url) => {
    const restrict = engineWith({ restrict: [{ path: LOGIN, ips: ['10.0.0.0/8'] }] });
    expect(await restrict(url)).toBe('ip.restrict');
    const limits = engineWith({
      rateLimits: [{ id: 'login', path: LOGIN, limit: 1, window: '1m' }],
    });
    expect([await limits(url), await limits(url)]).toEqual([undefined, 'ratelimit']);
  });

  it('leaves `allow` as it was', () => {
    const request = normalizeRequest(get('/docs/trpc/guides/intro'));
    expect(compileAllow([{ path: '/docs/trpc/guides/*' }])(request, null)).toBe('all');
  });
});

it('a procedure with a slash in its name is held in a batch', async () => {
  const ask = engineWith({ restrict: [{ path: '/api/trpc/admin/users', ips: ['10.0.0.0/8'] }] });
  for (const calls of ['x,admin/users', 'admin/users,x', 'x,admin%2Fusers'])
    expect([calls, await ask(`/api/trpc/${calls}?batch=1`)]).toEqual([calls, 'ip.restrict']);
  expect(await ask('/api/trpc/x,users?batch=1')).toBeUndefined();
});

describe('a rate limit and a tRPC batch', () => {
  const twenty = Array(20).fill('auth.login').join(',');

  it('counts each call', async () => {
    const ask = engineWith({ rateLimits: [{ id: 'login', path: LOGIN, limit: 19, window: '1m' }] });
    expect(await ask(`/api/trpc/${twenty}?batch=1`)).toBe('ratelimit');
  });

  it('counts only the calls it is for, once however they are read', async () => {
    const ask = engineWith({ rateLimits: [{ id: 'login', path: LOGIN, limit: 4, window: '1m' }] });
    const two = '/api/trpc/auth.login%2Cuser.me%2Cauth%2Elogin?batch=1';
    expect([await ask(two), await ask(two), await ask(two)]).toEqual([
      undefined,
      undefined,
      'ratelimit',
    ]);
  });

  it('counts requests when it has no path', async () => {
    const ask = engineWith({ rateLimits: [{ id: 'login', limit: 1, window: '1m' }] });
    expect(await ask(`/api/trpc/${twenty}?batch=1`)).toBeUndefined();
  });

  it('counts each failed call', async () => {
    const engine = createEngine(
      {
        mode: 'block',
        rateLimits: [{ id: 'login', path: LOGIN, limit: 20, window: '1m', count: 'failures' }],
      },
      { sinks: [], now: () => 0, countsFailures: true },
    );
    await engine.countFailure(get(`/api/trpc/${twenty}?batch=1`));
    expect((await engine.inspect(get(LOGIN))).blockedBy?.ruleId).toBe('ratelimit');
  });
});

describe('`allow` and a tRPC batch', () => {
  const opens = (path: string, url: string) =>
    compileAllow([{ path }])(normalizeRequest(get(url)), null) === 'all';

  it('opens a batch only when every call is opened', () => {
    expect(opens('/api/trpc/**', '/api/trpc/a,b?batch=1')).toBe(true);
    expect(opens('/api/trpc/user.me', '/api/trpc/user.me,auth.login?batch=1')).toBe(false);
    expect(opens('/api/trpc/user.me,auth.login', '/api/trpc/user.me,auth.login')).toBe(true);
    expect(opens('/api/trpc/user.me,auth.login', '/api/trpc/user.me,auth.login?batch=1')).toBe(
      false,
    );
  });

  it.each([...BATCHES, ...ORDINARY])('is never wider than without `batch=1`: %s', (url) => {
    const [path = ''] = url.split('?');
    for (const entry of ['/**', '/*', '/api/**', '/api/trpc/*', LOGIN, '/files/*'])
      if (opens(entry, url)) expect([entry, opens(entry, path)]).toEqual([entry, true]);
  });
});

describe('more calls than are looked at', () => {
  const many = (name: (i: number) => string) =>
    `/api/trpc/${Array.from({ length: 3000 }, (_, i) => name(i)).join(',')}?batch=1`;
  const long = [many((i) => `p${i}`), many(() => 'a'), `${'/trpc'.repeat(3000)}/a,b?batch=1`];
  const nested = `${'/trpc'.repeat(3000)}/a`;

  it('is not a page that makes the same call for each row', async () => {
    const ask = engineWith({ restrict: [{ path: LOGIN, ips: ['10.0.0.0/8'] }] });
    const rows = Array(500).fill('row.get').join(',');
    expect(await ask(`/api/trpc/${rows}?batch=1`)).toBeUndefined();
  });

  it('is taken to hold them all, and opened by nothing', async () => {
    for (const url of long) {
      const ask = engineWith({ restrict: [{ path: LOGIN, ips: ['10.0.0.0/8'] }] });
      expect(await ask(url)).toBe('ip.restrict');
      const allow = compileAllow([{ path: '/**' }]);
      expect(allow(normalizeRequest(get(url)), null)).not.toBe('all');
    }
  });

  it('costs little', async () => {
    const paths = Array.from({ length: 20 }, (_, i) => ({ path: `/p/${i}`, ips: ['10.0.0.0/8'] }));
    const full = `/api/trpc/${Array.from({ length: 120 }, (_, i) => `p${i}`).join('%2C')}?batch=1`;
    for (const url of [...long.slice(0, 2), full, nested]) {
      const ask = engineWith({ restrict: paths });
      await ask(url);
      const start = performance.now();
      await ask(url);
      expect(performance.now() - start).toBeLessThan(50);
    }
  });
});
