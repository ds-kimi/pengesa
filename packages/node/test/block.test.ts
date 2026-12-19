import { rmSync } from 'node:fs';
import type { SecurityEvent } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { currentContext, guard, hookReport, install, isBlockedError } from '../src/index.ts';
import { type FakePool, fakeApp } from './support/fake-pg.ts';
import { type Handler, readBody, startServer, type TestServer } from './support/server.ts';

const app = fakeApp();
const events: SecurityEvent[] = [];
const errors: unknown[] = [];
let server: TestServer;
let handled = 0;
let pool: FakePool;
let guarded: FakePool;

const unsafe = (name: string) => `SELECT * FROM users WHERE name = '${name}'`;
const ATTACK = "x' OR '1'='1";

const routes: Record<string, Handler> = {
  '/context': async (_req, res) => {
    const before = currentContext()?.head.url;
    await new Promise((resolve) => setTimeout(resolve, 5));
    res.end(JSON.stringify({ before, after: currentContext()?.head.url }));
  },
  '/auto': async (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
    res.end(JSON.stringify(await pool.query(unsafe(name))));
  },
  '/guard': async (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
    res.end(JSON.stringify(await guarded.query({ text: unsafe(name) })));
  },
  '/safe': async (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
    res.end(JSON.stringify(await pool.query('SELECT * FROM users WHERE name = $1', [name])));
  },
  '/body': async (req, res) => {
    const { name } = JSON.parse(await readBody(req)) as { name: string };
    res.end(JSON.stringify(await pool.query(unsafe(name))));
  },
  '/callback': (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
    pool.query(unsafe(name), (error, result) => {
      res.end(JSON.stringify({ blocked: isBlockedError(error), rows: result?.rows.length ?? 0 }));
    });
  },
  '/caught': async (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
    const outcome = await pool.query(unsafe(name)).catch((error: unknown) => error);
    res.setHeader('x-app', '1');
    res.statusCode = 200;
    res.write('the application carried on: ');
    res.end(String(isBlockedError(outcome)));
  },
};

beforeAll(async () => {
  install(
    {
      mode: 'block',
      rules: { 'sqli.sink': 'block' },
      deny: { ips: ['203.0.113.9'] },
      trustProxy: true,
      allow: [{ path: '/allowed/**', rules: ['sqli.sink'] }],
    },
    {
      root: app.root,
      log: false,
      sinks: [{ name: 'test', write: (event) => void events.push(event) }],
      onError: (error) => errors.push(error),
    },
  );
  pool = new app.pg.Pool();
  guarded = guard(new app.pg.Pool());
  server = await startServer((req, res) => {
    handled++;
    const path = (req.url ?? '/').split('?')[0] as string;
    const route = routes[path.replace('/allowed', '')];
    if (route) return route(req, res);
    res.statusCode = 404;
    res.end();
  });
});

afterAll(async () => {
  await server.close();
  rmSync(app.root, { recursive: true, force: true });
});

beforeEach(() => {
  events.length = 0;
  app.pg.Client.sent.length = 0;
  handled = 0;
});

const get = (path: string, headers: Record<string, string> = {}) =>
  fetch(`${server.url}${path}`, { headers });

describe('request context', () => {
  it('starts at dispatch and survives an await', async () => {
    const body = (await (await get('/context?a=1')).json()) as Record<string, string>;
    expect(body).toEqual({ before: '/context?a=1', after: '/context?a=1' });
  });

  it('does not exist outside a request', () => {
    expect(currentContext()).toBeUndefined();
  });
});

describe('request layer at dispatch', () => {
  it('answers 403 before the application sees a denied client', async () => {
    const res = await get('/context', { 'x-forwarded-for': '203.0.113.9' });
    expect(res.status).toBe(403);
    expect(handled).toBe(0);
    expect(events[0]).toMatchObject({ type: 'block', findings: [{ ruleId: 'ip.deny' }] });
  });

  it('lets everyone else through', async () => {
    expect((await get('/context', { 'x-forwarded-for': '203.0.113.10' })).status).toBe(200);
    expect(handled).toBe(1);
  });
});

describe('pg sink in block mode', () => {
  const attack = encodeURIComponent(ATTACK);

  it('blocks an injection through the automatic hook: the query never runs', async () => {
    const res = await get(`/auto?name=${attack}`);
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('<h1>403 Forbidden</h1>');
    expect(app.pg.Client.sent).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'block',
      mode: 'block',
      request: { method: 'GET' },
      findings: [{ ruleId: 'sqli.sink', action: 'block', source: 'query', key: 'name' }],
    });
  });

  it('blocks an injection through guard()', async () => {
    expect((await get(`/guard?name=${attack}`)).status).toBe(403);
    expect(app.pg.Client.sent).toEqual([]);
  });

  it('blocks an injection that arrives in a JSON body', async () => {
    const res = await fetch(`${server.url}/body`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: ATTACK }),
    });
    expect(res.status).toBe(403);
    expect(app.pg.Client.sent).toEqual([]);
    expect(events[0]?.findings[0]).toMatchObject({ source: 'body', key: 'name' });
  });

  it('reports the block through the callback of a callback-style query', async () => {
    const res = await get(`/callback?name=${attack}`);
    expect(res.status).toBe(403);
    expect(app.pg.Client.sent).toEqual([]);
  });

  it('keeps the 403 when the application catches the error and writes on', async () => {
    const res = await get(`/caught?name=${attack}`);
    expect(res.status).toBe(403);
    expect(res.headers.get('x-app')).toBeNull();
    expect(await res.text()).toContain('<h1>403 Forbidden</h1>');
    expect((await get('/context')).status).toBe(200);
  });

  it('lets the same input through when the query is parameterised', async () => {
    const res = await get(`/safe?name=${attack}`);
    expect(res.status).toBe(200);
    expect(app.pg.Client.sent).toEqual(['SELECT * FROM users WHERE name = $1']);
    expect(events).toEqual([]);
  });

  it('lets awkward but harmless input through an unsafe query', async () => {
    for (const name of ['Anne Marie', 'DROP TABLE users; -- or 1=1', 'a /* b */ c', '50% off']) {
      const res = await get(`/auto?name=${encodeURIComponent(name)}`);
      expect(res.status).toBe(200);
    }
    expect(app.pg.Client.sent).toHaveLength(4);
    expect(events).toEqual([]);
  });

  it('skips the rule for a request on the allow list', async () => {
    expect((await get(`/allowed/auto?name=${attack}`)).status).toBe(200);
    expect(events).toEqual([]);
  });
});

describe('hook report', () => {
  it('says a hook is active only once a call went through it', async () => {
    await get('/auto?name=a');
    await get('/guard?name=a');
    const report = hookReport();
    const byName = Object.fromEntries(report.hooks.map((h) => [h.name, h]));
    expect(byName['http.dispatch']?.status).toBe('active');
    expect(byName.pg?.status).toBe('active');
    expect(byName['guard:pg']?.text).toMatch(/^active \(\d+ calls seen\)$/);
  });

  it('counts sink calls that ran outside a request, and lets them run', async () => {
    const before = hookReport().callsWithoutContext;
    await pool.query(unsafe(ATTACK));
    expect(hookReport().callsWithoutContext).toBeGreaterThan(before);
    expect(app.pg.Client.sent).toHaveLength(1);
  });

  it('raised no internal error along the way', () => {
    expect(errors).toEqual([]);
  });
});

describe('a query that passes through several hooks', () => {
  it('is reported once', async () => {
    const both = guard(new app.pg.Pool());
    events.length = 0;
    const probe = await startServer(async (_req, res) => {
      await both.query("SELECT 'x' /* y */").catch(() => {});
      res.end('ok');
    });
    await fetch(`${probe.url}/?a=${encodeURIComponent("x' /* y")}`);
    await probe.close();
    expect(events).toHaveLength(1);
  });
});

describe('input past the tracking caps', () => {
  it('reports the request and lets the query run while the rule is a preview', async () => {
    const body = JSON.stringify({ pad: 'A'.repeat(1024 * 1024 + 10), name: ATTACK });
    const headers = { 'content-type': 'application/json' };
    const response = await fetch(`${server.url}/body`, { method: 'POST', body, headers });
    expect(response.status).toBe(200);
    expect(app.pg.Client.sent).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0]?.findings[0]).toMatchObject({ ruleId: 'input.untracked', action: 'flag' });
  });

  it('does not report a request that fits', async () => {
    const body = JSON.stringify({ name: 'ada' });
    const headers = { 'content-type': 'application/json' };
    await fetch(`${server.url}/body`, { method: 'POST', body, headers });
    expect(events).toEqual([]);
  });
});
