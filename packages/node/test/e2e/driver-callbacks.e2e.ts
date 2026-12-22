import mysql from 'mysql';
import mysql2 from 'mysql2';
import pg from 'pg';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMysql } from '../../../../tests/support/mysql.ts';
import { dockerAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, expectBlocked, send } from '../support/probe.ts';
import type { Handler } from '../support/server.ts';

// The connections are opened before any request, as a warm pool's are, so a
// driver that calls back from its socket calls back with no request around.
const SEED = `
  CREATE TABLE users (name VARCHAR(64));
  INSERT INTO users VALUES ('ada'), ('bob');
`;
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const stops: Array<() => void> = [];
let app: TestApp;
let pgPool: pg.Pool;
let two: mysql2.Pool;
let one: mysql.Pool;
let sql: postgres.Sql;

type Done = (error: Error | null, rows?: unknown) => void;
type Way = (name: string, done: Done) => unknown;

const pgLast: Way = (v, done) => pgPool.query(unsafe(v), (e, r) => done(e, r?.rows));
const twoLast: Way = (v, done) => two.query(unsafe(v), done);
const oneLast: Way = (v, done) => one.query(unsafe(v), done);

const ways: Record<string, Way> = {
  '/pg': (v, done) => pgPool.query('SELECT 1', () => pgLast(v, done)),
  '/pg-config': (v, done) =>
    pgPool.connect((_error, client, release) => {
      const callback = () => {
        release();
        pgLast(v, done);
      };
      client?.query({ text: 'SELECT 1', callback } as pg.QueryConfig);
    }),
  '/pg-events': (v, done) =>
    pgPool.connect((_error, client, release) => {
      const query = client?.query(new pg.Query('SELECT 1'));
      query?.on('end', () => {
        release();
        pgLast(v, done);
      });
    }),
  '/mysql2': (v, done) => two.query('SELECT 1', () => twoLast(v, done)),
  '/mysql2-execute': (v, done) => two.execute('SELECT 1', () => twoLast(v, done)),
  '/mysql2-events': (v, done) => two.query('SELECT 1').on('end', () => twoLast(v, done)),
  '/mysql2-prepare': (v, done) =>
    two.getConnection((_error, connection) => {
      connection.prepare('SELECT 1', (_failed, statement) => {
        statement.execute([], () => {
          connection.release();
          twoLast(v, done);
        });
      });
    }),
  '/mysql2-change-user': (v, done) =>
    two.getConnection((_error, connection) => {
      connection.changeUser({}, () => {
        connection.release();
        twoLast(v, done);
      });
    }),
  '/mysql-change-user': (v, done) =>
    one.getConnection((_error, connection) => {
      connection.changeUser({}, () => {
        connection.release();
        oneLast(v, done);
      });
    }),
  '/mysql-ping': (v, done) =>
    one.getConnection((_error, connection) => {
      connection.ping(() => {
        connection.release();
        oneLast(v, done);
      });
    }),
  '/mysql': (v, done) => one.query('SELECT 1', () => oneLast(v, done)),
  '/mysql-events': (v, done) => one.query('SELECT 1').on('end', () => oneLast(v, done)),
  '/postgres-rows': (v, done) => sql`SELECT 1`.forEach(() => void pgLast(v, done)),
};

const handler =
  (way: Way): Handler =>
  (req, res) =>
    new Promise((resolve) => {
      way(param(req.url, 'v'), (error, rows) => {
        if (!res.headersSent) res.end(error ? error.message : JSON.stringify(rows));
        resolve();
      });
    });

describe.skipIf(!dockerAvailable())('a query made in the callback of another', () => {
  beforeAll(async () => {
    const [a, b] = await Promise.all([
      startPostgres(SEED),
      startMysql(`ALTER USER 'root'@'%' IDENTIFIED WITH mysql_native_password BY 'pw'; ${SEED}`, [
        '--mysql-native-password=ON',
      ]),
    ]);
    stops.push(a.stop, b.stop);
    const routes = Object.entries(ways).map(([path, way]) => [path, handler(way)]);
    const rules = { 'sqli.sink': 'block' } as const;
    app = await startApp({ mode: 'block', rules }, Object.fromEntries(routes));
    pgPool = new pg.Pool({ connectionString: a.url, max: 1 });
    two = mysql2.createPool({ uri: b.url, connectionLimit: 1 });
    one = mysql.createPool(`${b.url}?connectionLimit=1`);
    sql = postgres(a.url, { max: 1 });
    await Promise.all([pgPool.query('SELECT 1'), two.promise().query('SELECT 1'), sql`SELECT 1`]);
    await new Promise((resolve) => one.query('SELECT 1', resolve));
  }, 180_000);

  afterAll(async () => {
    await app?.server.close();
    await Promise.all([pgPool?.end(), two?.promise().end(), sql?.end({ timeout: 1 })]);
    await new Promise((resolve) => (one ? one.end(resolve) : resolve(undefined)));
    for (const stop of stops) stop();
  });

  it.each(Object.keys(ways))('is checked: %s', async (path) => {
    await expectBlocked(app, path, 'sqli.sink');
    expect(await (await send(app, path, 'ada')).json()).toEqual([{ name: 'ada' }]);
    expect(app.errors).toEqual([]);
  });

  it('is compared with its own request when many wait for one connection', async () => {
    app.events.length = 0;
    const values = Array.from({ length: 30 }, (_, i) => (i % 3 ? 'ada' : ATTACK));
    for (const path of ['/pg', '/mysql2', '/mysql']) {
      const statuses = await Promise.all(
        values.map(async (v) => (await send(app, path, v)).status),
      );
      expect(statuses).toEqual(values.map((v) => (v === ATTACK ? 403 : 200)));
    }
    expect(app.events).toHaveLength(30);
  });
});
