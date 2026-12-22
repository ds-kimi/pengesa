import mysql from 'mysql2';
import mysqlPromise from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMysql } from '../../../../tests/support/mysql.ts';
import { dockerAvailable } from '../../../../tests/support/postgres.ts';
import { guardJob, hookReport, untrusted } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, AWKWARD, expectAllowed, expectBlocked, send } from '../support/probe.ts';
import type { Handler } from '../support/server.ts';

const SEED = `
  CREATE TABLE users (name VARCHAR(64), secret VARCHAR(64));
  INSERT INTO users VALUES ('ada', 's1'), ('O''Brien', 's2'), ('select', 's3');
`;
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const BOUND = 'SELECT name FROM users WHERE name = ?';

let app: TestApp;
let stop = () => {};
let pool: mysql.Pool;
let promised: mysqlPromise.Pool;
let single: mysqlPromise.Connection;
let literal: mysqlPromise.Connection;
let literalPool: mysql.Pool;

const rows =
  (run: (value: string) => Promise<unknown>): Handler =>
  async (req, res) => {
    res.end(JSON.stringify(await run(param(req.url, 'v'))));
  };

const viaCallback = (sql: string, values?: unknown[], through = pool) =>
  new Promise((resolve, reject) => {
    through.query(sql, values, (error, result) => (error ? reject(error) : resolve(result)));
  });

const viaCheckedOut = (sql: string) =>
  new Promise((resolve, reject) => {
    pool.getConnection((failed, connection) => {
      if (failed) return reject(failed);
      connection.query(sql, (error, result) => {
        connection.release();
        return error ? reject(error) : resolve(result);
      });
    });
  });

const backslashed = (v: string) => unsafe(v.replaceAll('\\', '\\\\').replaceAll("'", "\\'"));

const routes: Record<string, Handler> = {
  '/literal-backslash': rows(async (v) => (await literal.query(backslashed(v)))[0]),
  '/literal-pool': rows((v) => viaCallback(unsafe(v), undefined, literalPool)),
  '/pool-callback': rows((v) => viaCallback(unsafe(v))),
  '/checked-out': rows((v) => viaCheckedOut(unsafe(v))),
  '/pool-promise': rows(async (v) => (await promised.query(unsafe(v)))[0]),
  '/pool-execute': rows(async (v) => (await promised.execute(unsafe(v)))[0]),
  '/connection': rows(async (v) => (await single.query({ sql: unsafe(v) }))[0]),
  '/prepare': rows(async (v) => typeof (await single.prepare(unsafe(v)))),
  '/escaped': rows((v) => viaCallback(backslashed(v))),
  '/placeholder': rows((v) => viaCallback(BOUND, [v])),
  '/bound': rows(async (v) => (await promised.execute(BOUND, [v]))[0]),
};

describe.skipIf(!dockerAvailable())('mysql2 against a real MySQL', () => {
  beforeAll(async () => {
    const db = await startMysql(SEED);
    stop = db.stop;
    app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes);
    const ssl = { rejectUnauthorized: false };
    pool = mysql.createPool({ uri: db.url, ssl, connectionLimit: 2 });
    promised = mysqlPromise.createPool({ uri: db.url, ssl, connectionLimit: 2 });
    single = await mysqlPromise.createConnection({ uri: db.url, ssl });
    literal = await mysqlPromise.createConnection({ uri: db.url, ssl });
    await literal.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',NO_BACKSLASH_ESCAPES')");
    literalPool = mysql.createPool({ uri: db.url, ssl, connectionLimit: 1 });
    literalPool.on('connection', (c) =>
      c.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',NO_BACKSLASH_ESCAPES')"),
    );
    await viaCallback('SELECT 1', undefined, literalPool);
  });

  afterAll(async () => {
    await app?.server.close();
    await single?.end();
    await literal?.end();
    await new Promise((resolve) => (literalPool ? literalPool.end(resolve) : resolve(undefined)));
    await promised?.end();
    await new Promise((resolve) => (pool ? pool.end(resolve) : resolve(undefined)));
    stop();
  });

  const UNSAFE = [
    '/pool-callback',
    '/checked-out',
    '/pool-promise',
    '/pool-execute',
    '/connection',
  ];

  it.each([...UNSAFE, '/prepare'])('blocks an injection through %s', async (path) => {
    await expectBlocked(app, path, 'sqli.sink');
  });

  it('really was an injection: outside a request, where nothing is checked, every row comes back', async () => {
    const direct = await promised.query(unsafe(ATTACK));
    expect(direct[0]).toHaveLength(3);
  });

  // Round 6: the reviewer's case against the real engine.
  it('second order: a job blocks a stored name once it marks it', async () => {
    await promised.query('CREATE TABLE digest (name VARCHAR(64))');
    await promised.execute('INSERT INTO digest VALUES (?)', [ATTACK]);
    const job = (mark: boolean) =>
      guardJob('digest', async () => {
        const [rows] = (await promised.query('SELECT name FROM digest')) as unknown as [
          { name: string }[],
        ];
        const [row] = mark ? untrusted(rows) : rows;
        return (await promised.query(unsafe((row as { name: string }).name)))[0];
      })();
    expect(await job(false)).toHaveLength(3);
    await expect(job(true)).rejects.toMatchObject({ code: 'PENGESA_BLOCKED' });
  });

  it.each(['/placeholder', '/bound'])(
    'lets the same input through as a parameter in %s',
    async (path) => {
      await expectAllowed(app, path, [ATTACK, ...AWKWARD]);
    },
  );

  it('lets awkward input through when the application escaped it', async () => {
    await expectAllowed(app, '/escaped', AWKWARD);
    expect(await (await send(app, '/escaped', "O'Brien")).json()).toEqual([{ name: "O'Brien" }]);
  });

  // The pool cannot know the mode, so it takes the default; its connection knows.
  it('looks again when the connection a pool picked reads backslashes otherwise', async () => {
    app.events.length = 0;
    expect((await send(app, '/literal-pool', "\\' OR 1=1 -- ")).status).toBe(403);
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['sqli.sink']);
  });

  it('reads a backslash the way the connection does (NO_BACKSLASH_ESCAPES)', async () => {
    const value = "x' OR 1=1 -- ";
    await expectAllowed(app, '/escaped', [value]);
    app.events.length = 0;
    expect((await send(app, '/literal-backslash', value)).status).toBe(403);
    expect(app.events[0]?.findings[0]?.ruleId).toBe('sqli.sink');
    expect(await literal.query(backslashed(value))).toMatchObject([{ length: 3 }, {}]);
  });

  it('keeps serving and releases connections after blocks', async () => {
    for (let i = 0; i < 6; i++) await send(app, '/pool-execute', ATTACK);
    for (let i = 0; i < 6; i++) await send(app, '/checked-out', ATTACK);
    expect(await (await send(app, '/pool-promise', 'ada')).json()).toEqual([{ name: 'ada' }]);
    expect(await (await send(app, '/checked-out', 'ada')).json()).toEqual([{ name: 'ada' }]);
  });

  it('reports the hook as active, with no internal error', () => {
    const hook = hookReport().hooks.find((h) => h.name === 'mysql2');
    expect(hook?.status).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
