import { DatabaseSync } from 'node:sqlite';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, hookReport } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const SEED = `
  CREATE TABLE users (name TEXT, secret TEXT);
  INSERT INTO users VALUES ('ada', 's1'), ('O''Brien', 's2'), ('select', 's3');
`;
const ATTACK = "x' OR '1'='1";
const AWKWARD = ["O'Brien", 'select', 'DROP TABLE users; -- or 1=1', "it's 50% off /* really */"];
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const quoted = (name: string) => unsafe(name.replaceAll("'", "''"));

let app: TestApp;
let db: Database.Database;
let builtin: DatabaseSync;
const users = sqliteTable('users', { name: text('name'), secret: text('secret') });

const json =
  (run: (value: string) => unknown): Handler =>
  (req, res) => {
    res.end(JSON.stringify(run(param(req.url, 'v'))));
  };

const routes: Record<string, Handler> = {
  '/prepare': json((v) => db.prepare(unsafe(v)).all()),
  '/exec': json((v) => db.exec(unsafe(v)).open),
  '/pragma': json((v) => db.pragma(`table_info(${v})`)),
  '/bound': json((v) => db.prepare('SELECT name FROM users WHERE name = ?').all(v)),
  '/quoted': json((v) => db.prepare(quoted(v)).all()),
  '/builtin': json((v) => builtin.prepare(unsafe(v)).all()),
  '/builtin-bound': json((v) => builtin.prepare('SELECT name FROM users WHERE name = ?').all(v)),
  '/drizzle': json((v) => drizzle(db).select().from(users).where(sql`name = ${v}`).all()),
  '/drizzle-raw': json((v) => drizzle(db).all(sql.raw(unsafe(v)))),
};

beforeAll(async () => {
  app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes);
  db = new Database(':memory:');
  db.exec(SEED);
  builtin = guard(new DatabaseSync(':memory:'));
  builtin.exec(SEED);
});

afterAll(async () => {
  await app.server.close();
  db.close();
  builtin.close();
});

beforeEach(() => {
  app.events.length = 0;
});

const get = (path: string, value: string) => app.get(`${path}?v=${encodeURIComponent(value)}`);

describe('better-sqlite3 through the automatic hook', () => {
  it.each(['/prepare', '/exec', '/drizzle-raw'])('blocks an injection in %s', async (path) => {
    const res = await get(path, ATTACK);
    expect(res.status).toBe(403);
    expect(app.events).toHaveLength(1);
    expect(app.events[0]?.findings[0]).toMatchObject({ ruleId: 'sqli.sink', action: 'block' });
    expect(app.events[0]?.findings[0]?.reason).toContain('sqlite query (better-sqlite3)');
  });

  it('blocks an injection in a pragma', async () => {
    expect((await get('/pragma', 'users); DROP TABLE users; --')).status).toBe(403);
    expect((await (await get('/pragma', 'users')).json()) as unknown[]).toHaveLength(2);
  });

  it.each(['/bound', '/drizzle'])(
    'lets the same input through as a parameter in %s',
    async (path) => {
      const res = await get(path, ATTACK);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
      expect(app.events).toEqual([]);
    },
  );

  it('lets awkward but harmless input through', async () => {
    for (const value of AWKWARD) {
      expect((await get('/quoted', value)).status).toBe(200);
      expect((await get('/bound', value)).status).toBe(200);
    }
    expect(await (await get('/quoted', "O'Brien")).json()).toEqual([{ name: "O'Brien" }]);
    expect(app.events).toEqual([]);
  });
});

describe('node:sqlite through guard()', () => {
  it('blocks an injection and lets a parameter through', async () => {
    expect((await get('/builtin', ATTACK)).status).toBe(403);
    expect((await get('/builtin-bound', ATTACK)).status).toBe(200);
    expect(await (await get('/builtin', 'ada')).json()).toEqual([{ name: 'ada' }]);
  });
});

describe('hook report', () => {
  it('counts real calls for both hooks', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName['better-sqlite3']).toBe('active');
    expect(byName['guard:sqlite']).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
