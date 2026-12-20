import mysql from 'mysql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMysql } from '../../../../tests/support/mysql.ts';
import { dockerAvailable } from '../../../../tests/support/postgres.ts';
import { guard, hookReport } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, AWKWARD, expectAllowed, expectBlocked, send } from '../support/probe.ts';
import type { Handler } from '../support/server.ts';

// The classic driver predates `caching_sha2_password`, MySQL 8's default.
const SEED = `
  ALTER USER 'root'@'%' IDENTIFIED WITH mysql_native_password BY 'pw';
  CREATE TABLE users (name VARCHAR(64), secret VARCHAR(64));
  INSERT INTO users VALUES ('ada', 's1'), ('O''Brien', 's2'), ('select', 's3');
`;
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const escaped = (name: string) => unsafe(name.replaceAll('\\', '\\\\').replaceAll("'", "\\'"));
const BOUND = 'SELECT name FROM users WHERE name = ?';

let app: TestApp;
let stop = () => {};
let pool: mysql.Pool;
let guardedPool: mysql.Pool;
let single: mysql.Connection;

type Querier = Pick<mysql.Connection, 'query'>;

const run = (on: Querier, options: string | mysql.QueryOptions, values?: unknown[]) =>
  new Promise((resolve, reject) => {
    on.query(options, values, (error, result) => (error ? reject(error) : resolve(result)));
  });

const checkedOut = (sql: string) =>
  new Promise((resolve, reject) => {
    pool.getConnection((failed, connection) => {
      if (failed) return reject(failed);
      connection.query(sql, (error, result) => {
        connection.release();
        return error ? reject(error) : resolve(result);
      });
    });
  });

const rows =
  (go: (value: string) => Promise<unknown>): Handler =>
  async (req, res) => {
    res.end(JSON.stringify(await go(param(req.url, 'v'))));
  };

const routes: Record<string, Handler> = {
  '/pool': rows((v) => run(pool, unsafe(v))),
  '/options': rows((v) => run(single, { sql: unsafe(v) })),
  '/connection': rows((v) => run(single, unsafe(v))),
  '/checked-out': rows((v) => checkedOut(unsafe(v))),
  '/guarded': rows((v) => run(guardedPool, unsafe(v))),
  '/placeholder': rows((v) => run(pool, BOUND, [v])),
  '/escaped': rows((v) => run(pool, escaped(v))),
};

describe.skipIf(!dockerAvailable())('mysql (classic) against a real MySQL', () => {
  beforeAll(async () => {
    const db = await startMysql(SEED, ['--mysql-native-password=ON']);
    stop = db.stop;
    app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes);
    pool = mysql.createPool(`${db.url}?connectionLimit=2`);
    guardedPool = guard(mysql.createPool(`${db.url}?connectionLimit=1`));
    single = mysql.createConnection(db.url);
  }, 180_000);

  afterAll(async () => {
    await app?.server.close();
    await new Promise((resolve) => (single ? single.end(resolve) : resolve(undefined)));
    for (const one of [pool, guardedPool]) {
      await new Promise((resolve) => (one ? one.end(resolve) : resolve(undefined)));
    }
    stop();
  });

  it.each(['/pool', '/options', '/connection', '/checked-out', '/guarded'])(
    'blocks an injection through %s',
    async (path) => {
      await expectBlocked(app, path, 'sqli.sink');
    },
  );

  it('really was an injection: outside a request every row comes back', async () => {
    expect(await run(single, unsafe(ATTACK))).toHaveLength(3);
  });

  it.each(['/placeholder', '/escaped'])('lets the same input through in %s', async (path) => {
    await expectAllowed(app, path, [ATTACK, ...AWKWARD]);
  });

  it('keeps serving and releases connections after blocks', async () => {
    for (let i = 0; i < 6; i++) await send(app, '/pool', ATTACK);
    for (let i = 0; i < 6; i++) await send(app, '/guarded', ATTACK);
    expect(await (await send(app, '/pool', 'ada')).json()).toEqual([{ name: 'ada' }]);
    expect(await (await send(app, '/escaped', "O'Brien")).json()).toEqual([{ name: "O'Brien" }]);
  });

  it('reports both hooks as active, with no internal error', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName.mysql).toBe('active');
    expect(byName['guard:mysql']).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
