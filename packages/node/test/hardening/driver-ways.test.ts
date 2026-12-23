import { DatabaseSync } from 'node:sqlite';
import { MongoClient } from 'mongodb';
import mysql from 'mysql';
import mysql2 from 'mysql2';
import postgres from 'postgres';
import postgres3 from 'postgres3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guard } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, expectBlocked, send } from '../support/probe.ts';
import type { Handler } from '../support/server.ts';

// Functions of the drivers that send a query without the hooked one. There is
// no server: a call that passes fails to connect.
const DEAD = '127.0.0.1:1';
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const url = `postgres://u:pw@${DEAD}/app`;
const sql = postgres(url, { connect_timeout: 1, max: 1 });
const old = guard(postgres3(url, { connect_timeout: 1, max: 1 }));
const pool = mysql2.createPool({ uri: `mysql://u:pw@${DEAD}/app`, connectTimeout: 500 });
const client = new MongoClient(`mongodb://${DEAD}/app`, { serverSelectionTimeoutMS: 100 });
const users = client.db().collection('users');
let app: TestApp;
/** What came back to the application, also when pengesa answered the client. */
let told = '';

const filled = (on: { query: mysql.QueryFunction }, raw: unknown) =>
  new Promise((resolve, reject) => {
    on.query('SELECT name FROM users WHERE name = ?', [raw], (error, rows) =>
      error ? reject(error) : resolve(rows),
    );
  });
const classic = () => mysql.createConnection(`mysql://u:pw@${DEAD}/app`);
const quoted = (v: string) => `'${v}'`;
/** An application that fills values in itself, and forgets to escape them. */
const queryFormat = (text: string, values: string[]) =>
  text.replace('?', () => `'${values.shift()}'`);
const ownFormat = (v: string) =>
  filled(mysql.createConnection({ host: '127.0.0.1', port: 1, queryFormat } as never), v);
const tags = guard(new DatabaseSync(':memory:'));
tags.exec('CREATE TABLE users (name TEXT)');

const SQL: Record<string, (v: string) => PromiseLike<unknown>> = {
  '/batch': (v) => sql.batch([sql`SELECT 1`, sql.unsafe(unsafe(v))]),
  '/list': (v) => sql`SELECT 1 WHERE ${[sql`true`, sql.unsafe(`AND name = '${v}'`)]}`,
  '/list-v3': (v) => old`SELECT 1 WHERE ${[old`true`, old.unsafe(`AND name = '${v}'`)]}`,
  '/helper-v3': (v) => old`INSERT INTO users ${old({ name: old.unsafe(quoted(v)) } as never)}`,
  '/nested-helper-v3': (v) =>
    old`INSERT INTO users ${old({ name: old({ first: old.unsafe(quoted(v)) } as never) } as never)}`,
  '/folded-v3': (v) => {
    const all = Array.from({ length: 50 }, () => old`true`);
    const where = all.reduce(
      (left, right) => old`${left} AND ${right}`,
      old.unsafe(`'${v}' <> ''`),
    );
    return old`SELECT 1 WHERE ${where}`;
  },
  '/raw-mysql2': (v) => filled(pool as never, mysql2.raw(quoted(v))),
  '/own-format': ownFormat,
  '/raw-mysql': (v) => filled(classic(), mysql.raw(quoted(v))),
};
// Node 22 has no tag store.
if (typeof tags.createTagStore === 'function')
  SQL['/tag-store'] = async (v) => tags.createTagStore().all([unsafe(v)] as never);

const set = { $set: { seen: true } };
const MONGO: Record<string, (v: unknown) => unknown> = {
  '/array-filters': (v) => users.updateOne({}, set, { arrayFilters: [{ 'item.id': v }] }),
  '/cursor-filter': (v) => users.find().filter({ name: v }).toArray(),
  '/match': (v) => users.aggregate().match({ name: v }).toArray(),
  '/bulk-find': (v) => {
    const bulk = users.initializeOrderedBulkOp();
    bulk.find({ name: v }).delete();
    return bulk.execute();
  },
  '/bulk-update': (v) => {
    const bulk = users.initializeOrderedBulkOp();
    bulk.find({}).updateOne([{ $match: v }] as never);
    return bulk.execute();
  },
  '/bulk-raw': (v) => {
    const bulk = users.initializeOrderedBulkOp();
    bulk.raw({ deleteOne: { filter: { name: v } } } as never);
    return bulk.execute();
  },
  '/bulk-raw-again': async (v) => {
    const one = { deleteOne: { filter: { name: 'ada' as unknown } } };
    await users.bulkWrite([one] as never).catch(() => {});
    one.deleteOne.filter.name = v;
    const bulk = users.initializeOrderedBulkOp();
    bulk.raw(one as never);
    return bulk.execute();
  },
  '/db-command': (v) => client.db().command({ find: 'users', filter: { name: v } }),
  '/db-aggregate': (v) =>
    client
      .db()
      .aggregate([{ $match: { name: v } }])
      .toArray(),
  '/client-bulk': (v) =>
    client.bulkWrite([{ namespace: 'app.users', name: 'deleteMany', filter: { name: v } }]),
};

const attempt =
  (run: (value: string) => unknown): Handler =>
  async (req, res) => {
    const passed = await Promise.resolve(param(req.url, 'v'))
      .then(run)
      .then(
        () => 'ran',
        (error: Error) => error.message,
      );
    told = passed;
    if (!res.headersSent) res.end(passed);
  };

beforeAll(async () => {
  const parsed = Object.entries(MONGO).map(([path, run]) => [
    path,
    attempt((v) => run(JSON.parse(v))),
  ]);
  const plain = Object.entries(SQL).map(([path, run]) => [path, attempt(run)]);
  app = await startApp(
    { mode: 'block', rules: { 'sqli.sink': 'block', 'nosqli.sink': 'block' } },
    Object.fromEntries([...parsed, ...plain]),
  );
});

afterAll(async () => {
  await app.server.close();
  await Promise.all([sql.end({ timeout: 0 }), old.end({ timeout: 0 }), client.close()]);
  pool.end();
});

describe('another way to send a query', () => {
  it.each(Object.keys(SQL))('%s is checked', async (path) => {
    await expectBlocked(app, path, 'sqli.sink');
    expect(told).toContain('sqli.sink');
    const passed = await send(app, path, 'ada');
    expect([passed.status, app.events.length]).toEqual([200, 1]);
  });

  it.each(Object.keys(MONGO))('%s is checked', async (path) => {
    app.events.length = 0;
    expect((await send(app, path, '{"$ne":null}')).status).toBe(403);
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['nosqli.sink']);
    expect(told).toContain('nosqli.sink');
    expect((await send(app, path, JSON.stringify(ATTACK))).status).toBe(200);
    expect(app.events).toHaveLength(1);
  });

  it('reports no internal error', () => {
    expect(app.errors).toEqual([]);
  });
});
