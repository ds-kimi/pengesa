import { describe, expect, it } from 'vitest';
import {
  createEngine,
  DEFAULT_MAX_BODY_BYTES,
  type PengesaConfig,
  parseDuration,
  resolveConfig,
} from '../src/index.ts';

const env = {};

function problems(config: unknown): string {
  try {
    resolveConfig(config as PengesaConfig, env);
  } catch (error) {
    expect((error as { code?: string }).code).toBe('PENGESA_CONFIG');
    return (error as Error).message;
  }
  throw new Error('expected a config error');
}

describe('resolveConfig', () => {
  it('has safe defaults', () => {
    const c = resolveConfig({}, env);
    expect(c.mode).toBe('monitor');
    expect(c.trustProxy).toBe(false);
    expect(c.maxBodyBytes).toBe(DEFAULT_MAX_BODY_BYTES);
    expect(c.forcedByEnv).toBe(false);
  });

  it('accepts a full config', () => {
    const c = resolveConfig(
      {
        mode: 'block',
        rules: { 'probe.dotenv': 'off' },
        allow: [{ path: '/health' }, { ip: '10.0.0.0/8', rules: ['ratelimit'] }],
        deny: { ips: ['6.6.6.0/24'] },
        trustProxy: 1,
        rateLimits: [{ id: 'login', path: '/login', methods: ['post'], limit: 5, window: '1m' }],
        body: { maxBytes: 0 },
        timeBudgetMs: 5,
      },
      env,
    );
    expect(c.rateLimits).toEqual([
      {
        id: 'login',
        path: '/login',
        methods: ['POST'],
        limit: 5,
        windowMs: 60_000,
        key: 'ip',
        count: 'all',
      },
    ]);
    expect(c.maxBodyBytes).toBe(0);
  });

  it('lists every problem at once', () => {
    const message = problems({
      mode: 'on',
      extra: 1,
      rules: { a: 'yes' },
      allow: [{}, { path: 'x' }, { ip: 'nope' }, { rules: 'a' }, 3],
      deny: { ips: ['x'] },
      trustProxy: 'yes',
      rateLimits: [
        { id: 'a b', limit: 0, window: 'soon' },
        { id: 'a', limit: 1, window: 1 },
        { id: 'a', limit: 1, window: 1 },
        2,
      ],
      body: { maxBytes: -1 },
      timeBudgetMs: 0,
    });
    for (const part of [
      'unknown option "extra"',
      'mode must be',
      'rules["a"]',
      'allow[0] is empty',
      'allow[1].path must start',
      'allow[2].ip',
      'allow[3].rules',
      'allow[4] must be an object',
      'deny.ips[0]',
      'trustProxy must be',
      'rateLimits[0].id',
      'rateLimits[0].limit',
      'rateLimits[0].window',
      'rateLimits[2].id "a" is used twice',
      'rateLimits[3] must be an object',
      'body.maxBytes',
      'timeBudgetMs',
    ]) {
      expect(message).toContain(part);
    }
  });

  it('validates restrict and warns when trustProxy is off', () => {
    const message = problems({
      restrict: [
        { path: 'admin', ips: ['x'] },
        { path: '/a' },
        { path: '/b', ips: [], extra: 1 },
        2,
      ],
    });
    for (const part of [
      'restrict[0].path must start',
      'restrict[0].ips[0] is not an address',
      'restrict[1].ips must be a non-empty list',
      'restrict[2] has unknown keys: extra',
      'restrict[3] must be an object',
    ])
      expect(message).toContain(part);
    expect(problems({ restrict: {} })).toContain('restrict must be a list');
    const restrict = [{ path: '/admin/**', ips: ['10.0.0.0/8'] }];
    expect(resolveConfig({ restrict }, {}).warnings.join()).toContain(
      'restrict[0] limits /admin/**',
    );
    expect(resolveConfig({ restrict, trustProxy: 1 }, {}).warnings).toEqual([]);
  });

  it('rejects wrong section types', () => {
    expect(problems(null)).toContain('must be an object');
    const message = problems({
      rules: [],
      allow: {},
      deny: [],
      rateLimits: {},
      body: 1,
      trustProxy: ['x'],
    });
    for (const part of [
      'rules must be',
      'allow must be a list',
      'deny must be',
      'rateLimits must be a list',
      'body must be',
      'trustProxy has entries',
    ]) {
      expect(message).toContain(part);
    }
    expect(problems({ deny: { ips: 'x' } })).toContain('deny.ips must be a list');
  });
});

describe('PENGESA_MODE kill switch', () => {
  it('lowers block to monitor or off', () => {
    expect(resolveConfig({ mode: 'block' }, { PENGESA_MODE: 'monitor' })).toMatchObject({
      mode: 'monitor',
      forcedByEnv: true,
    });
    expect(resolveConfig({ mode: 'block' }, { PENGESA_MODE: ' OFF ' })).toMatchObject({
      mode: 'off',
      forcedByEnv: true,
    });
    expect(resolveConfig({ mode: 'off' }, { PENGESA_MODE: 'monitor' })).toMatchObject({
      mode: 'off',
      forcedByEnv: true,
    });
  });

  it('never raises protection', () => {
    const c = resolveConfig({}, { PENGESA_MODE: 'block' });
    expect(c.mode).toBe('monitor');
    expect(c.forcedByEnv).toBe(false);
    expect(c.warnings[0]).toContain('ignored');
  });

  it('reads no environment where there is none', () => {
    expect(resolveConfig({ mode: 'block' }).forcedByEnv).toBe(false);
  });

  it.skipIf(typeof process === 'undefined')('reads process.env when no env is given', () => {
    process.env.PENGESA_MODE = 'off';
    try {
      expect(resolveConfig({ mode: 'block' }).mode).toBe('off');
    } finally {
      delete process.env.PENGESA_MODE;
    }
  });

  it.skipIf(typeof process === 'undefined')(
    'on Deno, reads it only once access was granted, and never throws for it',
    () => {
      const g = globalThis as { Deno?: unknown };
      process.env.PENGESA_MODE = 'off';
      try {
        g.Deno = { permissions: { querySync: () => ({ state: 'prompt' }) } };
        expect(resolveConfig({ mode: 'block' }).mode).toBe('block');
        g.Deno = {
          permissions: {
            querySync: () => {
              throw new Error('NotCapable');
            },
          },
        };
        expect(resolveConfig({ mode: 'block' }).mode).toBe('block');
        g.Deno = { permissions: { querySync: () => ({ state: 'granted' }) } };
        expect(resolveConfig({ mode: 'block' }).mode).toBe('off');
      } finally {
        delete g.Deno;
        delete process.env.PENGESA_MODE;
      }
    },
  );
});

describe('parseDuration', () => {
  it('parses units', () => {
    expect([250, '500ms', '30s', '1m', '1.5h'].map((v) => parseDuration(v))).toEqual([
      250, 500, 30_000, 60_000, 5_400_000,
    ]);
    expect([0, -1, Number.NaN, '1d', '', '0s'].map((v) => parseDuration(v))).toEqual(
      Array(6).fill(undefined),
    );
  });
});

describe('allow entries by ip', () => {
  it('prod-x-132: warns when trustProxy is off, naming what is skipped', () => {
    const all = resolveConfig({ allow: [{ ip: '10.0.0.0/8' }] }).warnings;
    expect(all).toEqual([expect.stringContaining('every rule, sink rules included, is skipped')]);
    const some = resolveConfig({ allow: [{ ip: '10.0.0.1', rules: ['sqli.request'] }] }).warnings;
    expect(some[0]).toContain('rules sqli.request are skipped');
  });

  it('stays quiet with trustProxy set or with no ip', () => {
    expect(resolveConfig({ allow: [{ ip: '10.0.0.1' }], trustProxy: 1 }).warnings).toEqual([]);
    expect(resolveConfig({ allow: [{ path: '/health' }] }).warnings).toEqual([]);
  });
});

describe('user keys and deny.users', () => {
  it('reads deny.users and rate-limit keys', () => {
    const key = () => 'k';
    const config = resolveConfig({
      deny: { users: ['42'] },
      rateLimits: [
        { id: 'a', limit: 1, window: '1m', key: 'user', count: 'all' },
        { id: 'b', limit: 1, window: '1m', key },
      ],
    });
    expect(config.denyUsers).toEqual(['42']);
    expect(config.rateLimits.map((l) => l.key)).toEqual(['user', key]);
  });

  it('names a bad key, a bad user list and an unknown deny key', () => {
    let message = '';
    try {
      resolveConfig({
        deny: { users: [42], people: [] } as never,
        rateLimits: [{ id: 'a', limit: 1, window: '1m', key: 'email' as never }],
      });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('rateLimits[0].key must be "ip", "user" or a function');
    expect(message).toContain('deny has unknown keys: people');
    expect(message).toContain('deny.users must be a list of user ids');
  });
});

describe('failure-only limits', () => {
  const config = {
    rateLimits: [{ id: 'login', limit: 5, window: '1m', count: 'failures' as const }],
  };

  it('is a config error where the response status is not seen', () => {
    expect(() => createEngine(config, { sinks: [] })).toThrow(
      /rateLimits\[0\]\.count "failures" needs to see the response status/,
    );
    expect(() => createEngine(config, { sinks: [], countsFailures: true })).not.toThrow();
  });

  it('names a bad count', () => {
    expect(() =>
      resolveConfig({ rateLimits: [{ id: 'a', limit: 1, window: 1, count: 'some' as never }] }),
    ).toThrow(/rateLimits\[0\]\.count must be "all" or "failures"/);
  });
});
