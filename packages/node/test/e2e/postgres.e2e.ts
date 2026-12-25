import { sql as dsql } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import pg from 'pg';
import postgres from 'postgres';
import postgres3 from 'postgres3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { guard, guardJob, hookReport, untrusted } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, AWKWARD, expectAllowed, expectBlocked, send } from '../support/probe.ts';
import type { Handler } from '../support/server.ts';

const SEED = `
  CREATE TABLE users (name text, secret text);
  INSERT INTO users VALUES ('ada', 's1'), ('O''Brien', 's2'), ('select', 's3');
`;
const where = (name: string) => `name = '${name}'`;
const unsafe = (name: string) => `SELECT name FROM users WHERE ${where(name)}`;
const quoted = (name: string) => unsafe(name.replaceAll("'", "''"));
const users = pgTable('users', { name: text('name') });

let app: TestApp;
let stop = () => {};
let sql: postgres.Sql;
let old: postgres3.Sql;
let url = '';

const rows =
  (run: (value: string) => PromiseLike<unknown>): Handler =>
  async (req, res) => {
    res.end(JSON.stringify(await run(param(req.url, 'v'))));
  };

const routes: Record<string, Handler> = {
  '/unsafe': rows((v) => sql.unsafe(unsafe(v))),
  '/fragment': rows((v) => sql`SELECT name FROM users WHERE ${sql.unsafe(where(v))}`),
  '/begin': rows((v) => sql.begin((tx) => tx.unsafe(unsafe(v)))),
  '/cursor': rows(async (v) => {
    const out: unknown[] = [];
    for await (const chunk of sql.unsafe(unsafe(v)).cursor(10)) out.push(...chunk);
    return out;
  }),
  '/drizzle-raw': rows((v) => drizzle(sql).execute(dsql.raw(unsafe(v)))),
  '/tagged': rows((v) => sql`SELECT name FROM users WHERE name = ${v}`),
  '/unsafe-bound': rows((v) => sql.unsafe('SELECT name FROM users WHERE name = $1', [v])),
  '/drizzle': rows((v) => drizzle(sql).select().from(users).where(dsql`name = ${v}`)),
  '/quoted': rows((v) => sql.unsafe(quoted(v))),
  '/v3-unsafe': rows((v) => old.unsafe(unsafe(v))),
  '/v3-fragment': rows((v) => old`SELECT name FROM users WHERE ${old.unsafe(where(v))}`),
  '/v3-tagged': rows((v) => old`SELECT name FROM users WHERE name = ${v}`),
  '/v3-quoted': rows((v) => old.unsafe(quoted(v))),
};

describe.skipIf(!postgresAvailable())('postgres.js against a real Postgres', () => {
  beforeAll(async () => {
    const db = await startPostgres(SEED);
    stop = db.stop;
    url = db.url;
    app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes);
    sql = postgres(db.url, { max: 2, onnotice: () => {} });
    old = guard(postgres3(db.url, { max: 2, onnotice: () => {} }));
  });

  afterAll(async () => {
    await app?.server.close();
    await sql?.end({ timeout: 1 });
    await old?.end({ timeout: 1 });
    stop();
  });

  const UNSAFE = ['/unsafe', '/fragment', '/begin', '/cursor', '/drizzle-raw'];

  it.each(UNSAFE)('version 4, automatic hook: blocks an injection through %s', async (path) => {
    await expectBlocked(app, path, 'sqli.sink');
  });

  it.each(['/v3-unsafe', '/v3-fragment'])('version 3, guard(): blocks %s', async (path) => {
    await expectBlocked(app, path, 'sqli.sink');
  });

  it('really was an injection: outside a request every row comes back', async () => {
    expect(await sql.unsafe(unsafe(ATTACK))).toHaveLength(3);
    expect(await old.unsafe(unsafe(ATTACK))).toHaveLength(3);
  });

  it.each(['/tagged', '/unsafe-bound', '/drizzle', '/v3-tagged'])(
    'lets the same input through as a parameter in %s',
    async (path) => {
      await expectAllowed(app, path, [ATTACK, ...AWKWARD]);
    },
  );

  it.each(['/quoted', '/v3-quoted'])('lets awkward input through %s', async (path) => {
    await expectAllowed(app, path, AWKWARD);
    expect(await (await send(app, path, "O'Brien")).json()).toEqual([{ name: "O'Brien" }]);
  });

  it('keeps serving after blocks', async () => {
    for (let i = 0; i < 6; i++) await send(app, '/begin', ATTACK);
    expect(await (await send(app, '/begin', 'ada')).json()).toEqual([{ name: 'ada' }]);
  });

  // Round 6: the reviewer's case against the real engine, for both
  // Postgres drivers. A name stored with a bound insert is read back by a
  // job and concatenated into a query.
  it('second order: a job blocks a stored name once it marks it, through postgres.js and pg', async () => {
    const pool = guard(new pg.Pool({ connectionString: url, max: 1 }));
    try {
      await sql`CREATE TABLE digest (name text)`;
      await sql`INSERT INTO digest VALUES (${ATTACK})`;
      const job = (mark: boolean, run: (name: string) => Promise<unknown[]>) =>
        guardJob('digest', async () => {
          const rows = [...(await sql`SELECT name FROM digest`)] as unknown as { name: string }[];
          const [row] = mark ? untrusted(rows) : rows;
          return run((row as { name: string }).name);
        })();
      const viaPostgres = (name: string) => sql.unsafe(unsafe(name));
      const viaPg = async (name: string) => (await pool.query(unsafe(name))).rows;
      for (const run of [viaPostgres, viaPg]) {
        expect(await job(false, run)).toHaveLength(3);
        await expect(job(true, run)).rejects.toMatchObject({ code: 'PENGESA_BLOCKED' });
      }
    } finally {
      await pool.end();
    }
  });

  // Round 7: the guide's example unchanged, `untrusted()` on the `pg` result
  // itself, over 600 rows with the attacker last. Its metadata used to fill
  // the marks before the rows did.
  it('prod-x-112 a pg result of 600 rows marked whole blocks the last row', async () => {
    const pool = guard(new pg.Pool({ connectionString: url, max: 1 }));
    try {
      await sql`CREATE TABLE crowd (id serial, name text)`;
      await sql`INSERT INTO crowd (name) SELECT 'user ' || g FROM generate_series(1, 599) g`;
      await sql`INSERT INTO crowd (name) VALUES (${ATTACK})`;
      const job = guardJob('weekly-digest', async () => {
        const result = untrusted(await pool.query('SELECT name FROM crowd ORDER BY id'));
        for (const r of result.rows) await pool.query(unsafe(r.name));
      });
      await expect(job()).rejects.toMatchObject({ code: 'PENGESA_BLOCKED' });
    } finally {
      await pool.end();
    }
  });

  it('reports both hooks as active, with no internal error', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName.postgres).toBe('active');
    expect(byName['guard:postgres']).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
