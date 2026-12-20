import { DatabaseSync } from 'node:sqlite';
import Database from 'better-sqlite3';
import { MongoClient } from 'mongodb';
import mysql from 'mysql2/promise';
import pg from 'pg';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, guardJob, hookReport, untrusted } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';
import { ATTACK, BLOCK } from './support.ts';

// Round 6: second-order injection, as an outside reviewer reported it. A
// signup route stores a name with a parameterised insert, which is safe. A
// weekly digest job later reads the column and builds SQL by concatenation,
// with no request in scope. The value is not from the current request and
// there is no current request.

const DEAD = '127.0.0.1:1';
const db = guard(new Database(':memory:'));
const builtin = guard(new DatabaseSync(':memory:'));
const SCHEMA = `
  CREATE TABLE users (name TEXT, digest INTEGER);
  CREATE TABLE events (actor TEXT, secret TEXT);
  INSERT INTO events VALUES ('ann', 'ann-1'), ('bob', 'bob-1');
`;
db.exec(SCHEMA);
builtin.exec(SCHEMA);

const names = () =>
  db.prepare('SELECT name FROM users WHERE digest = 1').all() as { name: string }[];
const eventsOf = (name: string) =>
  db.prepare(`SELECT * FROM events WHERE actor = '${name}'`).all() as unknown[];

/** The reviewer's job: every row it could read, or the error it stopped on. */
function digest(read: (rows: { name: string }[]) => { name: string }[] = (rows) => rows) {
  const out: unknown[] = [];
  for (const r of read(names())) out.push(...eventsOf(r.name));
  return out;
}

const tryDigest = (job: () => unknown[]) => {
  try {
    return job();
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

let app: TestApp;

const routes: Record<string, Handler> = {
  '/signup': (req, res) => {
    db.prepare('INSERT INTO users VALUES (?, 1)').run(param(req.url, 'name'));
    res.end('ok');
  },
  // A later request that shows a stored name, unsafely.
  '/profile': (req, res) => {
    const row = db.prepare('SELECT name FROM users LIMIT 1').get() as { name: string };
    const marked = param(req.url, 'mark') ? untrusted(row) : row;
    try {
      res.end(JSON.stringify(eventsOf(marked.name)));
    } catch {
      res.end('blocked');
    }
  },
  // A job run while a request is served also checks the request's values.
  '/inline-job': (req, res) => {
    const job = guardJob('inline', () => eventsOf(param(req.url, 'name')));
    res.end(String(tryDigest(job)));
  },
};

beforeAll(async () => {
  // The allow list is for HTTP routes: an entry for a job's name does nothing.
  app = await startApp({ ...BLOCK, allow: [{ path: '/weekly-digest' }] }, routes);
});

afterAll(async () => {
  await app.server.close();
});

beforeEach(async () => {
  db.exec('DELETE FROM users');
  app.events.length = 0;
  await app.get(`/signup?name=${encodeURIComponent(ATTACK)}`);
  expect(names()).toEqual([{ name: ATTACK }]);
  expect(app.events).toEqual([]);
});

describe('round 6: second-order injection', () => {
  it('prod-x-104 documented limit: the digest job, as written, returns every row', () => {
    const before = hookReport().callsWithoutContext;
    expect(digest()).toHaveLength(2);
    expect(app.events).toEqual([]);
    expect(hookReport().callsWithoutContext).toBeGreaterThan(before);
  });

  it('prod-x-105 the digest in guardJob, with the rows marked untrusted, is blocked', () => {
    // `/weekly-digest` is on the allow list, and that does not apply to a job.
    const job = guardJob('weekly-digest', () => digest(untrusted));
    expect(tryDigest(job)).toBe('PENGESA_BLOCKED');
    expect(app.events).toHaveLength(1);
    const [event] = app.events;
    expect(event?.type).toBe('block');
    expect(event?.request).toEqual({ method: 'JOB', path: '/weekly-digest' });
    expect(event?.findings[0]).toMatchObject({
      ruleId: 'sqli.sink',
      source: 'stored',
      key: '0.name',
      value: ATTACK,
    });
  });

  it('prod-x-106 a queue payload that came from a request is blocked in its job', () => {
    const handler = guardJob('email', (job: { data: { name: string } }) =>
      eventsOf(untrusted(job.data).name),
    );
    expect(tryDigest(() => handler({ data: { name: ATTACK } }))).toBe('PENGESA_BLOCKED');
  });

  it('prod-x-107 a later request that marks the stored row untrusted is blocked', async () => {
    const res = await app.get('/profile?mark=1');
    expect(res.status).toBe(403);
    expect(app.events[0]?.findings[0]?.source).toBe('stored');
  });

  it('prod-x-108 documented limit: a later request that does not mark it reads every row', async () => {
    const res = await app.get('/profile');
    expect(JSON.parse(await res.text())).toHaveLength(2);
    expect(app.events).toEqual([]);
  });

  it('prod-x-109 a job started while a request is served is judged with the request', async () => {
    const res = await app.get(`/inline-job?name=${encodeURIComponent(ATTACK)}`);
    expect(await res.text()).toBe('PENGESA_BLOCKED');
    // The job reports as itself (round 7, prod-x-114), with the request's value.
    expect(app.events[0]?.request).toEqual({ method: 'JOB', path: '/inline' });
    expect(app.events[0]?.findings[0]).toMatchObject({ source: 'query', value: ATTACK });
  });
});

describe('what guardJob and untrusted leave alone', () => {
  const AWKWARD = ["O'Brien", 'select', 'DROP TABLE users; -- or 1=1', "it's 50% off /* really */"];
  const escaped = (name: string) => name.replaceAll("'", "''");

  it.each(AWKWARD)('a stored %j, escaped or bound, passes', (name) => {
    db.prepare('INSERT INTO users VALUES (?, 1)').run(name);
    const job = guardJob('safe', () => {
      for (const r of untrusted(names())) {
        if (r.name === ATTACK) continue;
        db.prepare(`SELECT * FROM events WHERE actor = '${escaped(r.name)}'`).all();
        db.prepare('SELECT * FROM events WHERE actor = ?').all(r.name);
        builtin.prepare(`SELECT * FROM events WHERE actor = '${escaped(r.name)}'`).all();
      }
      return [];
    });
    expect(tryDigest(job)).toEqual([]);
    expect(app.events).toEqual([]);
  });

  it('a job with nothing marked untrusted checks nothing and runs', () => {
    expect(guardJob('plain', () => digest())()).toHaveLength(2);
    expect(app.events).toEqual([]);
  });

  it('keeps the handler’s this, arguments and return value, sync and async', async () => {
    const target = {
      n: 2,
      twice: guardJob('m', function (this: { n: number }, x: number) {
        return this.n * x;
      }),
    };
    expect(target.twice(21)).toBe(42);
    expect(await guardJob('a', async (x: string) => x.toUpperCase())('ok')).toBe('OK');
  });

  it('carries the job context across await', async () => {
    const job = guardJob('later', async () => {
      const rows = untrusted(names());
      await new Promise((resolve) => setTimeout(resolve, 5));
      return eventsOf(rows[0]?.name ?? '');
    });
    await expect(job()).rejects.toMatchObject({ code: 'PENGESA_BLOCKED' });
  });

  it('does not let one job see the values of another', async () => {
    const first = guardJob('first', async () => untrusted(names()));
    const second = guardJob('second', () => eventsOf(ATTACK));
    await first();
    expect(second()).toHaveLength(2);
  });

  it('reports untracked input past 1,000 stored values', () => {
    const many = Array.from({ length: 1_200 }, (_, i) => `v${i} x`);
    const job = guardJob('bulk', () => {
      untrusted(many);
      return eventsOf('ann');
    });
    expect(job()).toHaveLength(1);
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['input.untracked']);
  });
});

// The same job through every supported driver. The three that need a
// server are tried at their own boundary: a blocked call never connects, a
// passing one reaches the connection error (`drivers.test.ts`).
describe('the digest job through every driver', () => {
  const pool = guard(mysql.createPool({ uri: `mysql://root:pw@${DEAD}/app`, connectTimeout: 500 }));
  const sql = guard(postgres(`postgres://postgres:pw@${DEAD}/app`, { connect_timeout: 1, max: 1 }));
  const pgPool = guard(new pg.Pool({ connectionString: `postgres://postgres:pw@${DEAD}/app` }));
  const client = guard(new MongoClient(`mongodb://${DEAD}/app`, { serverSelectionTimeoutMS: 200 }));
  const unsafe = (name: string) => `SELECT * FROM events WHERE actor = '${name}'`;

  afterAll(async () => {
    await pool.end();
    await sql.end({ timeout: 1 });
    await pgPool.end();
    await client.close();
  });

  const outcome = (run: (name: string) => unknown, stored: unknown = { name: ATTACK }) =>
    guardJob('digest', async () => {
      const row = untrusted(stored) as { name: string };
      try {
        await run(row.name);
        return 'ran';
      } catch (error) {
        const e = error as { code?: string; name?: string };
        return e.code === 'PENGESA_BLOCKED' ? 'blocked' : 'reached the driver';
      }
    })();

  it.each([
    ['better-sqlite3', (n: string) => db.prepare(unsafe(n)).all()],
    ['node:sqlite', (n: string) => builtin.prepare(unsafe(n)).all()],
    ['mysql2', (n: string) => pool.query(unsafe(n))],
    ['postgres', (n: string) => sql.unsafe(unsafe(n))],
    ['pg', (n: string) => pgPool.query(unsafe(n))],
  ])('%s: blocked', async (_driver, run) => {
    expect(await outcome(run)).toBe('blocked');
  });

  it.each([
    ['mysql2', (n: string) => pool.query(unsafe(n.replaceAll("'", "''")))],
    ['postgres', (n: string) => sql`SELECT * FROM events WHERE actor = ${n}`],
    ['pg', (n: string) => pgPool.query('SELECT * FROM events WHERE actor = $1', [n])],
  ])('%s: escaped or bound, reaches the driver', async (_driver, run) => {
    expect(await outcome(run)).toBe('reached the driver');
  });

  // A document stored from a JSON body and read back: its operator is in a key.
  const users = client.db().collection('users');
  const document = { name: { $ne: null } };

  it('mongodb: a stored operator used as a filter is blocked', async () => {
    expect(await outcome(() => users.findOne({ name: document.name }), document)).toBe('blocked');
  });

  it('mongodb: a stored string used as a filter value reaches the driver', async () => {
    expect(await outcome((n) => users.findOne({ name: n }))).toBe('reached the driver');
  });
});
