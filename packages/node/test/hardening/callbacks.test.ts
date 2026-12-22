import sqlite3 from 'sqlite3';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, expectBlocked, send } from '../support/probe.ts';
import type { Handler } from '../support/server.ts';

// `sqlite3` calls back from a native thread, `pg` and `mysql2` while they
// read a socket another request opened: the request is not around any more,
// and what the callback ran was not checked. The other drivers are run
// against real servers in `e2e/driver-callbacks.e2e.ts`.

const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const db = new sqlite3.Database(':memory:');
let app: TestApp;

type Done = (error: Error | null, rows?: unknown) => void;
const last = (name: string, done: Done) => db.all(unsafe(name), done);

const ways: Record<string, (name: string, done: Done) => void> = {
  '/all': (v, done) => db.all('SELECT 1', () => last(v, done)),
  '/run': (v, done) => db.run('SELECT 1', () => last(v, done)),
  '/exec': (v, done) => db.exec('SELECT 1', () => last(v, done)),
  '/each': (v, done) =>
    db.each(
      'SELECT 1',
      () => {},
      () => last(v, done),
    ),
  '/statement': (v, done) => {
    const statement = db.prepare('SELECT ? AS n');
    statement.get(1, () => statement.finalize(() => last(v, done)));
  },
};

const handlers = Object.entries(ways).map(([path, way]): [string, Handler] => [
  path,
  (req, res) =>
    new Promise((resolve) => {
      way(param(req.url, 'v'), (error, rows) => {
        if (!res.headersSent) res.end(error ? `error: ${error.message}` : JSON.stringify(rows));
        resolve();
      });
    }),
]);

beforeAll(async () => {
  const rules = { 'sqli.sink': 'block' } as const;
  app = await startApp({ mode: 'block', rules }, Object.fromEntries(handlers));
  await new Promise<void>((resolve) => {
    db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ada')", () => resolve());
  });
});

afterAll(async () => {
  await app.server.close();
  await new Promise((resolve) => db.close(resolve));
});

it.each(Object.keys(ways))('checks a query made in a callback: %s', async (path) => {
  await expectBlocked(app, path, 'sqli.sink');
  expect(await (await send(app, path, 'ada')).json()).toEqual([{ name: 'ada' }]);
});

it('keeps `this` of a sqlite3 callback, where the driver gives lastID', async () => {
  const id = await new Promise((resolve) => {
    db.run("INSERT INTO users VALUES ('bob')", function (this: { lastID: number }) {
      resolve(this.lastID);
    });
  });
  expect(id).toBe(2);
});

it('really was an injection', async () => {
  const rows = await new Promise((resolve) => last(ATTACK, (_error, found) => resolve(found)));
  expect(rows).not.toHaveLength(0);
});
