import type { SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, guardAction, guardRoute, isBlockedError, register } from '../src/index.ts';

// The guards on a Node server whose HTTP dispatch is not hooked, as on a
// platform that runs the handler without a server pengesa can see: the
// guard starts the context itself, and a sink block inside it becomes a 403
// rather than the framework's 500.

const ATTACK = "x' OR '1'='1";
const SINK_RULES = { 'sqli.sink': 'block', 'sqli.request': 'off' } as const;
const events: SecurityEvent[] = [];
let db: Database.Database;

const findUnsafe = (name: string) =>
  db.prepare(`SELECT name FROM users WHERE name = '${name}'`).all() as Array<{ name: string }>;

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://app.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'app.test', ...headers },
    body: JSON.stringify(body),
  });
}

beforeAll(() => {
  register(
    { mode: 'block', rules: SINK_RULES, trustProxy: true, deny: { users: ['mallory'] } },
    {
      log: false,
      hooks: { dispatch: false, childProcess: false, outbound: false, fs: false },
      sinks: [{ name: 'test', write: (event) => void events.push(event) }],
    },
  );
  db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ada'), ('bob');");
});

beforeEach(() => {
  events.length = 0;
});

describe('guardRoute without dispatch', () => {
  const route = guardRoute(async (request: Request) => {
    const { name } = (await request.json()) as { name: string };
    return Response.json(findUnsafe(name));
  });

  it('serves ordinary requests', async () => {
    const res = (await route(post('/api/users', { name: 'ada' }), {})) as Response;
    expect(await res.json()).toEqual([{ name: 'ada' }]);
  });

  it('answers 403 when a sink blocks inside the handler, and the query never runs', async () => {
    const res = (await route(post('/api/users', { name: ATTACK }), {})) as Response;
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'forbidden', code: 'PENGESA_BLOCKED' });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'block',
      request: { method: 'POST', path: '/api/users' },
      findings: [{ ruleId: 'sqli.sink', source: 'body', key: 'name' }],
    });
  });

  it('refuses an unsafe method sent from another site', async () => {
    const res = (await route(
      post('/api/users', { name: 'ada' }, { origin: 'https://evil.test' }),
      {},
    )) as Response;
    expect(res.status).toBe(403);
    expect(events[0]?.findings[0]).toMatchObject({ ruleId: 'csrf.origin', key: 'origin' });
  });

  it('refuses Origin: null unless the app lists it (CVE-2026-27978)', async () => {
    const res = (await route(
      post('/api/users', { name: 'ada' }, { origin: 'null' }),
      {},
    )) as Response;
    expect(res.status).toBe(403);
    const allowed = guardRoute(async () => new Response('ok'), { allowedOrigins: ['null'] });
    expect(((await allowed(post('/x', {}, { origin: 'null' }), {})) as Response).status).toBe(200);
  });

  it('does not check the origin of a GET, which a link can send', async () => {
    const get = guardRoute(async () => new Response('ok'));
    const request = new Request('http://app.test/x', { headers: { origin: 'https://evil.test' } });
    expect(((await get(request, {})) as Response).status).toBe(200);
  });

  it('accepts the own origin of the app and the ones it lists', async () => {
    const own = (await route(
      post('/api/users', { name: 'ada' }, { origin: 'http://app.test' }),
      {},
    )) as Response;
    expect(own.status).toBe(200);
    const listed = guardRoute(async () => new Response('ok'), { allowedOrigins: ['admin.test'] });
    const res = (await listed(post('/x', {}, { origin: 'https://admin.test' }), {})) as Response;
    expect(res.status).toBe(200);
    expect(events).toEqual([]);
  });

  it('limits calls per client address', async () => {
    const limited = guardRoute(async () => new Response('ok'), {
      rateLimit: { limit: 2, window: '1m' },
    });
    const from = (ip: string) => post('/limited', {}, { 'x-forwarded-for': ip });
    const answers: Response[] = [];
    for (const ip of ['192.0.2.1', '192.0.2.1', '192.0.2.1', '192.0.2.2'])
      answers.push((await limited(from(ip), {})) as Response);
    expect(answers.map((res) => res.status)).toEqual([200, 200, 429, 200]);
    expect(Number(answers[2]?.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(answers[2]?.headers.get('ratelimit-policy')).toBe('2;w=60');
    expect(events.map((event) => event.findings[0]?.ruleId)).toEqual(['ratelimit']);
  });
});

describe('guardAction without dispatch', () => {
  const find = guardAction(async (input: unknown) => findUnsafe((input as { name: string }).name));

  it('runs ordinary calls', async () => {
    expect(await find({ name: 'bob' })).toEqual([{ name: 'bob' }]);
  });

  it('checks the sinks against the arguments: the injection never runs', async () => {
    const error = await find({ name: ATTACK }).catch((caught: unknown) => caught);
    expect(isBlockedError(error)).toBe(true);
    expect(events[0]?.findings[0]).toMatchObject({
      ruleId: 'sqli.sink',
      source: 'body',
      key: '0.name',
    });
  });

  it('hands the block to onRefused when there is one', async () => {
    const safe = guardAction(
      async (input: unknown) => findUnsafe((input as { name: string }).name),
      {
        onRefused: (refusal) => ({ refused: refusal.ruleId }),
      },
    );
    expect(await safe({ name: ATTACK })).toEqual({ refused: 'sqli.sink' });
  });
});

describe('guard auth naming the user', () => {
  const route = guardRoute(
    async (request: Request) => {
      const { name } = (await request.json()) as { name: string };
      return Response.json(findUnsafe(name));
    },
    { auth: (request) => ({ id: request.headers.get('x-user') ?? '' }) },
  );

  it('puts the id from auth on events', async () => {
    const res = (await route(post('/u', { name: ATTACK }, { 'x-user': 'ada' }), {})) as Response;
    expect(res.status).toBe(403);
    expect(events.at(-1)?.user).toEqual({ id: 'ada' });
  });

  it('refuses a user on deny.users before the handler runs', async () => {
    const res = (await route(post('/u', { name: 'ada' }, { 'x-user': 'mallory' }), {})) as Response;
    expect(res.status).toBe(403);
    expect(events.map((e) => e.findings[0]?.ruleId)).toEqual(['user.deny']);
  });
});

describe('guard limit counting failures', () => {
  const route = guardRoute(async () => new Response('ok'), {
    rateLimit: { limit: 2, window: '1m', count: 'failures' },
    auth: (request) => request.headers.get('x-pass') === 'yes',
  });
  const from = (pass: string) =>
    post('/f', {}, { 'x-forwarded-for': '198.51.100.9', 'x-pass': pass });

  it('counts refused calls only, then refuses with 429', async () => {
    const statuses: number[] = [];
    for (const pass of ['yes', 'yes', 'no', 'yes', 'no', 'yes', 'yes'])
      statuses.push(((await route(from(pass), {})) as Response).status);
    expect(statuses).toEqual([200, 200, 401, 200, 401, 429, 429]);
  });
});
