import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Client, createClient } from '@libsql/client';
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
let dir: string;
let db: Client;
let guarded: Client;

const rows =
  (go: (value: string) => Promise<unknown>): Handler =>
  async (req, res) => {
    res.end(JSON.stringify(await go(param(req.url, 'v'))));
  };

const inTransaction = async (on: Client, sql: string) => {
  const tx = await on.transaction('read');
  try {
    return (await tx.execute(sql)).rows;
  } finally {
    tx.close();
  }
};

const routes: Record<string, Handler> = {
  '/execute': rows(async (v) => (await db.execute(unsafe(v))).rows),
  '/object': rows(async (v) => (await db.execute({ sql: unsafe(v), args: [] })).rows),
  '/batch': rows(async (v) => (await db.batch(['SELECT 1', unsafe(v)], 'read'))[1]?.rows),
  '/multiple': rows(async (v) => (await db.executeMultiple(unsafe(v)), [])),
  '/transaction': rows((v) => inTransaction(db, unsafe(v))),
  '/guarded': rows(async (v) => (await guarded.execute(unsafe(v))).rows),
  '/guarded-transaction': rows((v) => inTransaction(guarded, unsafe(v))),
  '/bound': rows(async (v) => (await db.execute(BOUND, [v])).rows),
  '/named': rows(async (v) => (await db.execute({ sql: BOUND, args: [v] })).rows),
  '/quoted': rows(async (v) => (await db.execute(quoted(v))).rows),
};

beforeAll(async () => {
  app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes);
  dir = mkdtempSync(join(tmpdir(), 'pengesa-libsql-'));
  db = createClient({ url: `file:${join(dir, 'a.db')}` });
  await db.executeMultiple(SEED);
  guarded = guard(createClient({ url: `file:${join(dir, 'b.db')}` }));
  await guarded.executeMultiple(SEED);
});

afterAll(async () => {
  await app.server.close();
  db.close();
  guarded.close();
  // Windows releases the database files a moment after close(): retry, and
  // leave the temp folder behind rather than fail the run if it stays locked.
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {}
});

describe('@libsql/client in local file mode', () => {
  it.each([
    '/execute',
    '/object',
    '/batch',
    '/multiple',
    '/transaction',
    '/guarded',
    '/guarded-transaction',
  ])('blocks an injection through %s', async (path) => {
    await expectBlocked(app, path, 'sqli.sink');
  });

  it.each(['/bound', '/named', '/quoted'])('lets the same input through in %s', async (path) => {
    await expectAllowed(app, path, [ATTACK, ...AWKWARD]);
  });

  it('really was an injection: outside a request every row comes back', async () => {
    expect((await db.execute(unsafe(ATTACK))).rows).toHaveLength(3);
    expect(await (await send(app, '/quoted', "O'Brien")).json()).toMatchObject([
      { name: "O'Brien" },
    ]);
  });

  it('reports both hooks as active, with no internal error', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName['@libsql/client']).toBe('active');
    expect(byName['guard:libsql']).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
