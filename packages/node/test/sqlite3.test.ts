import sqlite3 from 'sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guard, hookReport } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import { ATTACK, AWKWARD, expectAllowed, expectBlocked, send } from './support/probe.ts';
import type { Handler } from './support/server.ts';

const SEED = `
  CREATE TABLE users (name TEXT, secret TEXT);
  INSERT INTO users VALUES ('ada', 's1'), ('O''Brien', 's2'), ('select', 's3');
`;
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const quoted = (name: string) => unsafe(name.replaceAll("'", "''"));
const BOUND = 'SELECT name FROM users WHERE name = ?';

let app: TestApp;
let db: sqlite3.Database;
let guarded: sqlite3.Database;

type Run = (done: (error: Error | null, rows?: unknown) => void, v: string) => void;

const rows =
  (run: Run): Handler =>
  async (req, res) => {
    const v = param(req.url, 'v');
    const result = await new Promise((resolve, reject) => {
      run((error, value) => (error ? reject(error) : resolve(value)), v);
    });
    res.end(JSON.stringify(result));
  };

const finalized = (statement: sqlite3.Statement, values: unknown[], done: Parameters<Run>[0]) =>
  statement.all(values, (error, result) => statement.finalize(() => done(error, result)));

const routes: Record<string, Handler> = {
  '/all': rows((done, v) => db.all(unsafe(v), done)),
  '/get': rows((done, v) => db.get(unsafe(v), (e, row) => done(e, [row]))),
  '/each': rows((done, v) =>
    db.each(
      unsafe(v),
      () => {},
      (e) => done(e, []),
    ),
  ),
  '/run': rows((done, v) => db.run(unsafe(v), (e) => done(e, []))),
  '/exec': rows((done, v) => db.exec(unsafe(v), (e) => done(e, []))),
  '/prepare': rows((done, v) => finalized(db.prepare(unsafe(v)), [], done)),
  '/guarded': rows((done, v) => guarded.all(unsafe(v), done)),
  '/bound': rows((done, v) => db.all(BOUND, [v], done)),
  '/spread': rows((done, v) => db.all(BOUND, v, done)),
  '/prepared-bound': rows((done, v) => finalized(db.prepare(BOUND), [v], done)),
  '/quoted': rows((done, v) => db.all(quoted(v), done)),
};

const open = () =>
  new Promise<sqlite3.Database>((resolve, reject) => {
    const one = new sqlite3.Database(':memory:', (e) => (e ? reject(e) : resolve(one)));
  });
const seed = (one: sqlite3.Database) =>
  new Promise((resolve, reject) => one.exec(SEED, (e) => (e ? reject(e) : resolve(one))));

beforeAll(async () => {
  app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes);
  db = await open();
  await seed(db);
  guarded = guard(await open());
  await seed(guarded);
});

afterAll(async () => {
  await app.server.close();
  db.close();
  guarded.close();
});

describe('sqlite3 through the automatic hook', () => {
  it.each(['/all', '/get', '/each', '/run', '/exec', '/prepare', '/guarded'])(
    'blocks an injection through %s',
    async (path) => {
      await expectBlocked(app, path, 'sqli.sink');
    },
  );

  it.each(['/bound', '/spread', '/prepared-bound', '/quoted'])(
    'lets the same input through as data in %s',
    async (path) => {
      await expectAllowed(app, path, [ATTACK, ...AWKWARD]);
    },
  );

  it('still answers normal queries', async () => {
    expect(await (await send(app, '/quoted', "O'Brien")).json()).toEqual([{ name: "O'Brien" }]);
    expect(await (await send(app, '/all', 'ada')).json()).toEqual([{ name: 'ada' }]);
  });

  it('reports both hooks as active, with no internal error', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName.sqlite3).toBe('active');
    expect(byName['guard:sqlite3']).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
