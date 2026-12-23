import { MongoClient } from 'mongodb';
import mysql from 'mysql2/promise';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guard, hookReport } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import { ATTACK } from './support/probe.ts';
import { type Handler, startServer } from './support/server.ts';

// The drivers at their own boundary, with no server behind them: a blocked
// call must never try to connect, and a call that passes must get as far as
// the connection error. The same routes run against real servers in
// `e2e/`.
const DEAD = '127.0.0.1:1';
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;

let app: TestApp;
const pool = mysql.createPool({ uri: `mysql://root:pw@${DEAD}/app`, connectTimeout: 500 });
const sql = postgres(`postgres://postgres:pw@${DEAD}/app`, { connect_timeout: 1, max: 1 });
const client = new MongoClient(`mongodb://${DEAD}/app`, { serverSelectionTimeoutMS: 200 });
const users = client.db().collection('users');

const attempt =
  (run: (value: string) => PromiseLike<unknown>): Handler =>
  async (req, res) => {
    const value = param(req.url, 'v');
    const error = await Promise.resolve()
      .then(() => run(value))
      .then(
        () => undefined,
        (e: { code?: string; name?: string }) => e,
      );
    res.end(String(error?.code ?? error?.name));
  };

const routes: Record<string, Handler> = {
  '/mysql2': attempt((v) => pool.query(unsafe(v))),
  '/mysql2-bound': attempt((v) => pool.execute('SELECT name FROM users WHERE name = ?', [v])),
  '/postgres': attempt((v) => sql.unsafe(unsafe(v))),
  '/postgres-bound': attempt((v) => sql`SELECT name FROM users WHERE name = ${v}`),
  '/mongodb': attempt((v) => users.findOne({ name: JSON.parse(v) })),
  '/mongodb-cursor': attempt((v) => users.find({ name: JSON.parse(v) }).toArray()),
};

beforeAll(async () => {
  const rules = { 'sqli.sink': 'block', 'nosqli.sink': 'block' } as const;
  app = await startApp({ mode: 'block', rules }, routes);
});

afterAll(async () => {
  await app.server.close();
  await pool.end();
  await sql.end({ timeout: 1 });
  await client.close();
});

const get = (path: string, query: string) => app.get(`${path}?${query}`);
const value = (v: string) => `v=${encodeURIComponent(v)}`;
const OPERATOR = `v=${encodeURIComponent('{"$ne":null}')}`;

describe('a blocked call at the driver boundary', () => {
  it.each([
    ['/mysql2', value(ATTACK)],
    ['/postgres', value(ATTACK)],
    ['/mongodb', OPERATOR],
    ['/mongodb-cursor', OPERATOR],
  ])('%s answers 403 and the driver never connects', async (path, query) => {
    app.events.length = 0;
    const res = await get(path, query);
    expect(res.status).toBe(403);
    expect(app.events).toHaveLength(1);
    expect(app.events[0]?.type).toBe('block');
  });
});

describe('a call that passes', () => {
  it.each([
    ['/mysql2', value("O'Brien".replace("'", "\\'")), 'ECONNREFUSED'],
    ['/mysql2-bound', value(ATTACK), 'ECONNREFUSED'],
    ['/postgres', value('ada'), 'ECONNREFUSED'],
    ['/postgres-bound', value(ATTACK), 'ECONNREFUSED'],
    ['/mongodb', value('"ada"'), 'MongoServerSelectionError'],
  ])('%s reaches the driver, which fails to connect', async (path, query, failure) => {
    app.events.length = 0;
    const res = await get(path, query);
    expect([res.status, await res.text()]).toEqual([200, failure]);
    expect(app.events).toEqual([]);
  });
});

describe('hook report', () => {
  it('marks every driver hook active after real calls', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName).toMatchObject({ mysql2: 'active', postgres: 'active', mongodb: 'active' });
    expect(app.errors).toEqual([]);
  });
});

describe('guard()', () => {
  it('reports an object it does not know and returns it untouched', () => {
    const before = app.errors.length;
    const odd = { anything: true };
    expect(guard(odd)).toBe(odd);
    expect(String(app.errors[before])).toContain('unsupported object');
    app.errors.length = before;
  });

  it('says that an object of another library is checked in part', async () => {
    const query = async () => [];
    // The methods of a `mariadb` pool, of PGlite, and of a client of `pg`.
    const mariadb = { query, execute: query, batch: query, getConnection: query, escapeId: query };
    const pglite = { query, exec: query, transaction: query };
    for (const [db, told] of [
      [Object.create(mariadb), 1],
      [Object.create(pglite), 1],
      [Object.create({ query, connect: query }), 0],
    ] as const) {
      app.errors.length = 0;
      guard(db);
      expect(app.errors.map(String)).toHaveLength(told);
    }
    app.errors.length = 0;
  });

  it('adds its own hook to a class the automatic hook already patched', async () => {
    guard(pool);
    guard(sql);
    guard(client);
    const probe = await startServer(routes['/mysql2-bound'] as Handler);
    await fetch(`${probe.url}/?v=1`);
    await probe.close();
    const names = hookReport().hooks.map((h) => h.name);
    expect(names).toEqual(
      expect.arrayContaining(['guard:mysql2', 'guard:postgres', 'guard:mongodb']),
    );
    expect(hookReport().hooks.find((h) => h.name === 'guard:mysql2')?.status).toBe('active');
  });
});
