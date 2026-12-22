import { describe, expect, it } from 'vitest';
import {
  createEngine,
  type Detector,
  defineDetector,
  type EngineOptions,
  type SecurityEvent,
} from '../src/index.ts';

const base = { id: 'app.a', on: 'request', why: 'test', check: () => undefined } as const;

function start(detectors: unknown, rules = {}, options: EngineOptions = {}) {
  const events: SecurityEvent[] = [];
  const errors: string[] = [];
  const engine = createEngine(
    { mode: 'block', rules },
    {
      sinks: [{ name: 'test', write: (event) => void events.push(event) }],
      onError: (error) => errors.push((error as Error).message),
      detectors: detectors as Detector[],
      ...options,
    },
  );
  return { engine, events, errors };
}

describe('detectors at startup', () => {
  it.each([
    ['not a list', {}, 'detectors must be a list'],
    ['no object', [null], 'detectors[0] must come from defineDetector'],
    ['no id', [{ ...base, id: undefined }], 'detectors[0]: id must be "app."'],
    ['another prefix', [{ ...base, id: 'sqli.sink' }], 'detector "sqli.sink": id must be "app."'],
    ['an upper-case id', [{ ...base, id: 'app.Invoice' }], 'detector "app.Invoice": id must be'],
    ['the same id twice', [base, base], 'detector "app.a" is listed twice'],
    ['an unknown kind', [{ ...base, on: 'redis' }], 'on must be one of request, sql, mongo'],
    ['a kind of Object', [{ ...base, on: 'toString' }], 'on must be one of'],
    ['no reason', [{ ...base, why: ' ' }], 'why must say'],
    ['no check', [{ ...base, check: 'x' }], 'check must be a function'],
    ['an async check', [{ ...base, check: async () => undefined }], 'check must be synchronous'],
    ['a route without /', [{ ...base, routes: ['GET api'] }], 'route "GET api" must look like'],
    ['a bad pattern', [{ ...base, routes: ['/a*'] }], 'route "/a*": "*" must be a whole segment'],
    ['a route of Next', [{ ...base, routes: ['/a/[id]'] }], 'is written ":id"'],
    ['an optional segment', [{ ...base, routes: ['/a/:id?'] }], 'is written ":id"'],
    ['a segment with a pattern', [{ ...base, routes: ['/a/:id(\\d+)'] }], 'is written ":id"'],
    ['an encoded route', [{ ...base, routes: ['/caf%C3%A9'] }], 'write the path decoded'],
    ['a job that is not watched', [{ ...base, on: 'sql', routes: ['JOB /a'] }], 'needs jobs: true'],
    ['no route', [{ ...base, routes: [] }], 'routes must be a list with at least one'],
    ['jobs on a request', [{ ...base, jobs: true }], 'a job has no request'],
  ])('refuses %s, by name', (_, detectors, message) => {
    expect(() => start(detectors)).toThrow(message);
  });

  it('refuses a setting for a detector that is not there', () => {
    expect(() => start([base], { 'app.b': 'block' })).toThrow('rules["app.b"]: no detector');
  });

  it('keeps the prefix for the application', () => {
    const rule = { id: 'app.x', level: 'stable', phase: 'request', description: '' } as const;
    expect(() => start([], {}, { rules: [{ ...rule, check: () => null }] })).toThrow(
      '"app." is kept',
    );
  });

  it('says which detectors have nothing to run on outside Node', () => {
    const { errors } = start([{ ...base, on: 'sql' }]);
    expect(errors).toEqual([expect.stringContaining('detectors app.a')]);
  });
});

describe('request detectors in the engine', () => {
  const price = defineDetector({
    id: 'app.price',
    on: 'request',
    routes: ['POST /shops/:shop/orders'],
    why: 'the price comes from the client',
    check: ({ request }) => {
      const { price } = (request.body ?? {}) as { price?: unknown };
      return price === undefined
        ? undefined
        : { reason: 'a price was sent', value: request.params.shop, unsure: price === 'maybe' };
    },
  });
  const order = (price: unknown, path = '/shops/S1/orders') => ({
    method: 'POST',
    url: path,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ price }),
  });

  it('report in block mode, and block once set to', async () => {
    const quiet = start([price]);
    expect((await quiet.engine.inspect(order(1))).action).toBe('flag');
    const strict = start([price], { 'app.price': 'block' });
    const decision = await strict.engine.inspect(order(1));
    expect(decision.blockedBy).toMatchObject({ ruleId: 'app.price', value: 'S1' });
    expect((await strict.engine.inspect(order('maybe'))).action).toBe('flag');
    expect((await strict.engine.inspect(order(undefined))).action).toBe('allow');
    expect((await strict.engine.inspect(order(1, '/shops/S1'))).action).toBe('allow');
  });

  it.each([
    ['/shops/S1%2Fx/orders', 'S1/x'],
    ['/shops/S1%252fx/orders', 'S1/x'],
    ['/shops/S1%5C/orders', 'S1'],
    ['/shops/S1\\x/orders', 'S1/x'],
    ['/a/../shops/%2F/orders', '/'],
    ['/shops/S1%2F/orders', 'S1'],
  ])('see the segment that holds a slash in %s', async (path, value) => {
    const { engine } = start([price], { 'app.price': 'block' });
    expect((await engine.inspect(order(1, path))).blockedBy).toMatchObject({ value });
  });

  it('all run, however long the body took to read', async () => {
    const slow = defineDetector({
      id: 'app.slow',
      on: 'request',
      why: 'takes longer than the rules may',
      check: () => {
        for (const end = performance.now() + 30; performance.now() < end; );
      },
    });
    const { engine } = start([slow, price], { 'app.price': 'block' });
    expect((await engine.inspect(order(1))).action).toBe('block');
  });

  it('do not run when off, or for a request on the allow list', async () => {
    const off = start([price], { 'app.price': 'off' });
    expect((await off.engine.inspect(order(1))).action).toBe('allow');
    const engine = createEngine(
      { allow: [{ path: '/shops/**', rules: ['app.price'] }] },
      { detectors: [price], sinks: [] },
    );
    expect((await engine.inspect(order(1))).action).toBe('allow');
  });

  it.each([
    ['a form', 'application/x-www-form-urlencoded', '{"price":5}', { price: 5 }],
    ['a form with files', 'multipart/form-data; boundary=b', '{"price":5}', { price: 5 }],
    ['another charset', 'application/json; charset=utf-16', '{"price":5}', { price: 5 }],
    // Each reading is a real one for some handler, so neither may hide the other.
    [
      'JSON that is also a form',
      'application/x-www-form-urlencoded',
      '{"price":1,"x":"&price=5&"}',
      { price: ['5', 1], x: '&price=5&' },
    ],
    [
      'a form, sent as one',
      'application/x-www-form-urlencoded',
      'price=5&a=1',
      { price: '5', a: '1' },
    ],
    ['a list', 'application/json', '[{"price":5}]', [{ price: 5 }]],
  ])('read a body sent as %s', async (_, type, text, body) => {
    let seen: unknown;
    const { engine } = start([
      {
        ...base,
        check: ({ request }: { request: { body: unknown } }) => {
          seen = request.body;
        },
      },
    ]);
    const bytes = new TextEncoder().encode(text);
    await engine.inspect({
      method: 'POST',
      url: '/',
      headers: { 'content-type': type },
      body: bytes,
    });
    expect(seen).toMatchObject(body);
    expect(Object.keys(seen as object).filter((key) => !key.startsWith('{'))).toEqual(
      expect.arrayContaining(Object.keys(body)),
    );
  });

  it('see a request they cannot confuse', async () => {
    let seen: Record<string, unknown> = {};
    const { engine } = start([
      {
        ...base,
        check: ({ request }: { request: typeof seen }) => {
          seen = request;
        },
      },
    ]);
    await engine.inspect({
      method: 'get',
      url: '/a/%2e%2e/b?id=1&id=2&__proto__=x&one=1',
      headers: { cookie: 'sid=first; sid=second', 'X-Team': 't' },
      body: 'not json',
    });
    expect(seen).toMatchObject({ method: 'GET', path: '/b', body: undefined });
    expect(seen.query).toMatchObject({ id: ['1', '2'], one: '1' });
    expect(Object.keys(seen.query as object)).toContain('__proto__');
    expect(seen.cookies).toEqual({ sid: 'first' });
    expect(seen.headers).toMatchObject({ 'x-team': 't' });
  });
});

describe('a detector that fails', () => {
  const get = { method: 'GET', url: '/' };
  it('lets the request through, is reported once a minute, and stops after 20', async () => {
    let now = 0;
    let calls = 0;
    const { engine, errors } = start(
      [
        {
          ...base,
          check: () => {
            calls++;
            throw new Error('boom');
          },
        },
      ],
      { 'app.a': 'block' },
      { now: () => now },
    );
    for (let i = 0; i < 10; i++) expect((await engine.inspect(get)).action).toBe('allow');
    expect(errors).toEqual(['detector app.a failed, the call was let through: boom']);
    now = 60_000;
    await engine.inspect(get);
    expect(errors).toHaveLength(2);
    for (let i = 0; i < 20; i++) await engine.inspect(get);
    expect(calls).toBe(20);
    expect(errors[2]).toBe(
      'detector app.a failed 20 times and never worked: it is off, and tried again once a minute: boom',
    );
    expect(errors).toHaveLength(3);
    now = 120_000;
    for (let i = 0; i < 5; i++) await engine.inspect(get);
    expect(calls).toBe(21);
  });

  it('stays on when it worked before, however often a client makes it fail', async () => {
    const check = ({ request }: { request: { query: Record<string, unknown> } }) =>
      (request.query.a as string).trim() === 'x' ? { reason: 'x' } : undefined;
    const { engine } = start([{ ...base, check }], { 'app.a': 'block' });
    const bad = { ...get, url: '/?a=x' };
    expect((await engine.inspect(bad)).action).toBe('block');
    for (let i = 0; i < 60; i++) await engine.inspect({ ...get, url: '/' });
    expect((await engine.inspect(bad)).action).toBe('block');
  });

  it('counts only failures in a row', async () => {
    let calls = 0;
    const check = () => {
      if (++calls % 20) throw new Error('boom');
    };
    const { engine } = start([{ ...base, check }]);
    for (let i = 0; i < 60; i++) await engine.inspect(get);
    expect(calls).toBe(60);
  });

  it.each([
    ['a promise', () => Promise.resolve({ reason: 'x' }), 'must be synchronous'],
    ['a text', () => 'bad', 'must return nothing or { reason }'],
    ['no reason', () => ({}), 'must return nothing or { reason }'],
  ])('counts %s as a failure', async (_, check, message) => {
    const { engine, errors } = start([{ ...base, check }], { 'app.a': 'block' });
    expect((await engine.inspect(get)).action).toBe('allow');
    expect(errors).toEqual([expect.stringContaining(message)]);
  });
});
