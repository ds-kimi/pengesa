import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_CALLS } from '../src/runtime/routes/calls.ts';
import { CHOSEN_HOST, MAX_SHAPES } from '../src/runtime/routes/inventory.ts';
import { partSent } from '../src/runtime/routes/names/sent.ts';
import { type RouteRecord, routeList } from '../src/runtime/routes/record.ts';
import { param, startApp, type TestApp } from './support/app.ts';

const dir = mkdtempSync(join(tmpdir(), 'pengesa-calls-'));
let app: TestApp;
let db: Database.Database;
let other: Server;
let port = 0;
let atStartup: Database.Statement;

const v = (url: string | undefined) => param(url, 'v');

beforeAll(async () => {
  other = createServer((_req, res) => void res.end('ok'));
  await new Promise<void>((done) => other.listen(0, '127.0.0.1', done));
  port = (other.address() as AddressInfo).port;
  app = await startApp(
    { mode: 'monitor' },
    {
      '/literal': (req, res) => {
        db.prepare(
          `SELECT name FROM users WHERE name = '${v(req.url).replaceAll("'", "''")}'`,
        ).all();
        res.end();
      },
      '/unsafe': (req, res) => {
        db.prepare(`SELECT name FROM users WHERE name = '${v(req.url)}'`).all();
        res.end();
      },
      '/label': (req, res) => {
        db.prepare(`SELECT name AS "${v(req.url)}" FROM users`).all();
        res.end();
      },
      '/sort': (req, res) => {
        const column = /\w+/.exec(v(req.url))?.[0];
        db.prepare(`SELECT name FROM users ORDER BY ${column} DESC`).all();
        res.end();
      },
      '/escaped': (req, res) => {
        db.prepare(`SELECT name AS "by ${v(req.url).replaceAll('"', '""')}" FROM users`).all();
        res.end();
      },
      '/header': (req, res) => {
        db.prepare(`SELECT name AS ${req.headers['x-label'] ?? 'label'} FROM users`).all();
        res.end();
      },
      '/bare': (req, res) => {
        db.prepare(`SELECT name AS ${v(req.url)} FROM users`).all();
        res.end();
      },
      '/brackets': (req, res) => {
        db.prepare(`SELECT name AS [by ${v(req.url)}] FROM users`).all();
        res.end();
      },
      '/encoded': (req, res) => {
        const label = decodeURIComponent(String(req.headers['x-label']));
        db.prepare(`SELECT name AS "${label}" FROM users`).all();
        res.end();
      },
      '/key': async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        db.prepare(`SELECT name AS "${Object.keys(JSON.parse(body))[0]}" FROM users`).all();
        res.end();
      },
      '/startup': (_req, res) => {
        atStartup.all('sekrit');
        res.end();
      },
      '/many': (req, res) => {
        const from = Number(v(req.url));
        for (let i = from; i < from + 30; i++) db.prepare(`SELECT 1 AS c${i}`).all();
        res.end();
      },
      '/burst': (_req, res) => {
        for (let i = 0; i <= MAX_CALLS; i++) db.prepare(`SELECT ${i}`).all();
        res.end();
      },
      '/fixed-host': async (_req, res) => {
        await (await fetch(`http://127.0.0.1:${port}/`)).text();
        res.end();
      },
      '/open-host': async (req, res) => {
        await (await fetch(v(req.url))).text();
        res.end();
      },
    },
    { status: join(dir, 'status.json') },
  );
  db = new Database(':memory:');
  db.exec("CREATE TABLE users (name TEXT, sekrit TEXT); INSERT INTO users (name) VALUES ('ada')");
  atStartup = db.prepare('SELECT name FROM users WHERE name = ?');
});

afterAll(async () => {
  await app.server.close();
  other.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function seen(path: string, ...values: string[]): Promise<RouteRecord> {
  for (const value of values) {
    const res = await app.get(`${path}?v=${encodeURIComponent(value)}`);
    expect(res.status).toBe(200);
    await res.text();
  }
  const route = () => routeList().find((r) => r.path === path);
  await expect.poll(() => route()?.hits).toBe(values.length);
  return route() as RouteRecord;
}

describe('queries and hosts per route', () => {
  it('keeps one shape for one line of code, never a value', async () => {
    const route = await seen('/literal', 'sekrit', "O'Brien", 'ada');
    expect(route.shapes).toHaveLength(1);
    expect(route.shapes?.[0]).toMatch(/^select name from users where name = \?$/i);
    expect(route.moreShapes).toBeUndefined();
    expect(JSON.stringify(routeList())).not.toMatch(/sekrit|Brien/);
  });

  it('leaves out a query that a rule reported', async () => {
    const route = await seen('/unsafe', 'ada', "x' OR '1'='1");
    expect(app.events.some((e) => e.findings[0]?.ruleId === 'sqli.sink')).toBe(true);
    expect(route.shapes).toHaveLength(1);
    expect(route.shapes?.[0]).not.toMatch(/ or /i);
  });

  it('a part of a host that the client chose is not written down', () => {
    const sent = new Set(['acme', 'com', '1']);
    expect(partSent('acme.api.test', sent)).toBe(true);
    for (const host of ['api.example.com', '10.0.1.1']) expect(partSent(host, sent)).toBe(false);
  });

  it('leaves out a query with a name the client chose, and says so', async () => {
    const route = await seen('/label', 'sekritcolumn', 'sekrit two');
    expect(route.shapes ?? []).toEqual([]);
    expect(route.moreShapes).toBe(true);
    expect(JSON.stringify(routeList())).not.toMatch(/sekrit/);
  });

  it.each([
    ['/sort', ['-sekrit', 'sekrit:desc']],
    ['/escaped', ['se"krit', 'zq']],
  ])('knows the name in %s however it was sent', async (path, values) => {
    const route = await seen(path, ...values);
    expect([route.shapes ?? [], route.moreShapes]).toEqual([[], true]);
  });

  it.each([
    ['/bare', ['zoésekrit', '[sekrit-two]', '"sekrit three"']],
    ['/brackets', ['sekrit-two', 'zoé']],
  ])('knows letters beyond ASCII and the brackets of SQLite in %s', async (path, values) => {
    const route = await seen(path, ...values);
    expect([route.shapes ?? [], route.moreShapes]).toEqual([[], true]);
  });

  it.each([
    ['/encoded', { headers: { 'x-label': 'zo%C3%A9%20sekrit' } }],
    [
      '/key',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"sekrit@example.com":1}',
      },
    ],
  ])('knows a value the application decoded or took from a key in %s', async (path, init) => {
    await (await fetch(app.server.url + path, init)).text();
    const route = () => routeList().find((r) => r.path === path);
    await expect.poll(() => route()?.hits).toBe(1);
    expect([route()?.shapes ?? [], route()?.moreShapes]).toEqual([[], true]);
  });

  it('knows a name from a header of the application, not the words every browser sends', async () => {
    const get = async (headers: Record<string, string>) => {
      await (await fetch(`${app.server.url}/header`, { headers })).text();
      return routeList().find((route) => route.path === '/header');
    };
    await get({ 'x-label': 'sekrit' });
    await get({ 'x-kind': 'label2', 'sec-fetch-dest': 'label' });
    await expect
      .poll(() => routeList().find((route) => route.path === '/header')?.shapes)
      .toEqual(['select name as label from users']);
  });

  it('sees a statement prepared before any request', async () => {
    expect((await seen('/startup', '')).shapes).toHaveLength(1);
  });

  it('is bounded per route and per request, and says so', async () => {
    const many = await seen('/many', '0', '30');
    expect(many.shapes).toHaveLength(MAX_SHAPES);
    expect(many.moreShapes).toBe(true);
    const burst = await seen('/burst', '');
    expect(burst.shapes).toHaveLength(1);
    expect(burst.moreShapes).toBe(true);
  });

  it('names the hosts the app chose, not the ones a request value named', async () => {
    const fixed = await seen('/fixed-host', '', '');
    expect(fixed.hosts).toEqual([`127.0.0.1:${port}`]);
    const open = await seen('/open-host', `http://127.0.0.1:${port}/`);
    expect(open.hosts).toEqual([CHOSEN_HOST]);
    expect(app.errors).toEqual([]);
  });
});
