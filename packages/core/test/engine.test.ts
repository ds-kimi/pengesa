import { describe, expect, it } from 'vitest';
import {
  createBudget,
  createEngine,
  type EngineOptions,
  type PengesaConfig,
  type Rule,
  type SecurityEvent,
} from '../src/index.ts';

const attack: Rule = {
  id: 'test.attack',
  level: 'stable',
  phase: 'request',
  description: 'query contains attack',
  check: (req, ctx) => {
    for (const v of req.values) {
      if (v.source === 'query' && ctx.variants(v.value).some((x) => x.includes('<script>'))) {
        return { reason: 'script tag', source: v.source, key: v.key, value: v.value };
      }
    }
    return null;
  },
};

const bodyRule: Rule = {
  ...attack,
  id: 'test.body',
  phase: 'body',
  check: (req) => (req.body?.includes('evil') ? { reason: 'evil body' } : null),
};

function setup(config: PengesaConfig = {}, options: EngineOptions = {}) {
  const events: SecurityEvent[] = [];
  const errors: unknown[] = [];
  const engine = createEngine(config, {
    env: {},
    rules: [attack, bodyRule],
    sinks: [{ name: 'mem', write: (e) => void events.push(e) }],
    onError: (e) => errors.push(e),
    ...options,
  });
  return { engine, events, errors };
}

const bad = { method: 'GET', url: '/?q=%3Cscript%3E', socketIp: '1.2.3.4' };
const good = { method: 'GET', url: '/?q=shoes', socketIp: '1.2.3.4' };

describe('engine modes', () => {
  it('flags in monitor mode (the default) and reports it', async () => {
    const { engine, events } = setup();
    const decision = await engine.inspect(bad);
    expect(decision.action).toBe('flag');
    expect(decision.findings[0]).toMatchObject({
      ruleId: 'test.attack',
      wouldBlock: true,
      action: 'flag',
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.request.ip).toBe('1.2.3.4');
  });

  it('blocks in block mode and allows clean requests silently', async () => {
    const { engine, events } = setup({ mode: 'block' });
    expect((await engine.inspect(bad)).action).toBe('block');
    expect((await engine.inspect(good)).action).toBe('allow');
    expect(events.map((e) => e.type)).toEqual(['block']);
  });

  it('does nothing in off mode or under PENGESA_MODE=off', async () => {
    expect((await setup({ mode: 'off' }).engine.inspect(bad)).action).toBe('allow');
    const forced = setup({ mode: 'block' }, { env: { PENGESA_MODE: 'off' } });
    expect((await forced.engine.inspect(bad)).action).toBe('allow');
  });

  it('cannot block under PENGESA_MODE=monitor, even with per-rule block', async () => {
    const { engine } = setup(
      { mode: 'block', rules: { 'test.attack': 'block' } },
      { env: { PENGESA_MODE: 'monitor' } },
    );
    expect((await engine.inspect(bad)).action).toBe('flag');
  });

  it('runs body rules only when asked', async () => {
    const { engine } = setup({ mode: 'block' });
    const req = {
      method: 'POST',
      url: '/',
      body: 'evil',
      headers: { 'content-type': 'text/plain' },
    };
    expect((await engine.inspect(req, ['request'])).action).toBe('allow');
    expect((await engine.inspect(req)).action).toBe('block');
  });
});

describe('allow and deny lists', () => {
  it('skips allowed paths, matched on the canonical path', async () => {
    const { engine } = setup({ mode: 'block', allow: [{ path: '/public/**' }] });
    expect((await engine.inspect({ ...bad, url: '/public/x?q=%3Cscript%3E' })).action).toBe(
      'allow',
    );
    expect(
      (await engine.inspect({ ...bad, url: '/public/..%2fadmin?q=%3Cscript%3E' })).action,
    ).toBe('block');
  });

  it('blocks denied addresses', async () => {
    const { engine } = setup({ mode: 'block', deny: { ips: ['1.2.3.0/24'] } });
    const decision = await engine.inspect(good);
    expect(decision.blockedBy?.ruleId).toBe('ip.deny');
  });
});

describe('restrict', () => {
  const restrict = [{ path: '/admin/**', ips: ['10.0.0.0/8', 'fd00::/8'] }];
  const at = (url: string, socketIp: string) => ({ method: 'GET', url, headers: {}, socketIp });

  it('refuses a restricted path from outside, allows inside, IPv4 and IPv6 CIDRs', async () => {
    const { engine } = setup({ mode: 'block', restrict });
    const outside = await engine.inspect(at('/admin/users', '8.8.8.8'));
    expect(outside.blockedBy?.ruleId).toBe('ip.restrict');
    expect((await engine.inspect(at('/admin/users', '10.1.2.3'))).action).toBe('allow');
    expect((await engine.inspect(at('/admin/users', 'fd00::1'))).action).toBe('allow');
    expect((await engine.inspect(at('/admin/x', '2001:db8::1'))).blockedBy?.ruleId).toBe(
      'ip.restrict',
    );
    expect((await engine.inspect(at('/shop', '8.8.8.8'))).action).toBe('allow');
  });

  it('matches the canonical path and the address behind a trusted proxy', async () => {
    const { engine } = setup({ mode: 'block', restrict, trustProxy: 1 });
    const encoded = at('/public/..%2fadmin/x', '8.8.8.8');
    expect((await engine.inspect(encoded)).blockedBy?.ruleId).toBe('ip.restrict');
    const via = (client: string) => ({
      ...at('/admin/x', '10.0.0.9'),
      headers: { 'x-forwarded-for': client },
    });
    expect((await engine.inspect(via('8.8.8.8'))).blockedBy?.ruleId).toBe('ip.restrict');
    expect((await engine.inspect(via('10.1.1.1'))).action).toBe('allow');
  });

  it('only reports in monitor mode', async () => {
    const { engine, events } = setup({ restrict });
    expect((await engine.inspect(at('/admin', '8.8.8.8'))).action).toBe('flag');
    expect(events[0]?.findings[0]?.ruleId).toBe('ip.restrict');
  });
});

describe('rate limits', () => {
  it('blocks past the limit, keyed on the resolved client address', async () => {
    let now = 0;
    const { engine } = setup(
      { mode: 'block', trustProxy: 1, rateLimits: [{ id: 'all', limit: 2, window: '1m' }] },
      { now: () => now },
    );
    const from = (ip: string) => ({
      ...good,
      socketIp: '10.0.0.1',
      headers: { 'x-forwarded-for': ip },
    });
    expect((await engine.inspect(from('5.5.5.5'))).action).toBe('allow');
    expect((await engine.inspect(from('5.5.5.5'))).action).toBe('allow');
    const third = await engine.inspect(from('5.5.5.5'));
    expect(third.blockedBy?.ruleId).toBe('ratelimit');
    expect((await engine.inspect(from('6.6.6.6'))).action).toBe('allow');
    now = 120_000;
    expect((await engine.inspect(from('5.5.5.5'))).action).toBe('allow');
  });
});

describe('fail open', () => {
  it('allows when the engine itself fails', async () => {
    const store = {
      hit: () => Promise.reject(new Error('redis down')),
      peek: () => ({ windowStart: 0, current: 0, previous: 0 }),
      reset() {},
      close() {},
    };
    const { engine, events, errors } = setup(
      { mode: 'block', rateLimits: [{ id: 'x', limit: 1, window: 1000 }] },
      { store },
    );
    const decision = await engine.inspect(good);
    expect(decision).toMatchObject({ action: 'allow', error: 'redis down' });
    expect(errors).toHaveLength(1);
    expect(events[0]?.type).toBe('error');
  });

  it('allows when the request cannot even be normalised', async () => {
    const { engine, events } = setup({ mode: 'block' });
    const decision = await engine.inspect({ method: undefined as never, url: '/' });
    expect(decision.action).toBe('allow');
    expect(events).toEqual([]);
  });

  it('survives throwing rules, sinks and error reporters', async () => {
    const boom: Rule = {
      ...attack,
      id: 'test.boom',
      check: () => {
        throw new Error('rule bug');
      },
    };
    const engine = createEngine(
      { mode: 'block' },
      {
        env: {},
        rules: [boom, attack],
        sinks: [
          {
            name: 's',
            write: () => {
              throw new Error('sink');
            },
          },
        ],
        onError: () => {
          throw new Error('reporter');
        },
      },
    );
    expect((await engine.inspect(bad)).action).toBe('block');
  });

  it('rejects invalid rules and config at startup', () => {
    expect(() => createEngine({}, { env: {}, rules: [{ ...attack, id: 'Bad' }] })).toThrow(
      /Invalid rules/,
    );
    expect(() => createEngine({ mode: 'nope' as never }, { env: {} })).toThrow(
      /Invalid pengesa config/,
    );
  });
});

describe('time budget', () => {
  it('stops running rules once spent', async () => {
    const slow: Rule = {
      ...attack,
      id: 'test.slow',
      check: () => {
        const end = Date.now() + 5;
        while (Date.now() < end) {}
        return null;
      },
    };
    const engine = createEngine(
      { mode: 'block', timeBudgetMs: 1 },
      { env: {}, rules: [slow, attack], sinks: [] },
    );
    const decision = await engine.inspect(bad);
    expect(decision).toMatchObject({ action: 'allow', timedOut: true });
  });

  it('expires', () => {
    let t = 0;
    const over = createBudget(10, () => t);
    expect(over()).toBe(false);
    t = 11;
    expect(over()).toBe(true);
  });
});
