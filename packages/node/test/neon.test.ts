import { neon, neonConfig, Pool } from '@neondatabase/serverless';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guard, hookReport } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import { ATTACK, AWKWARD, expectAllowed, expectBlocked } from './support/probe.ts';
import type { Handler } from './support/server.ts';

// No Neon proxy runs here: HTTP queries go to a fake endpoint that records
// what it was sent, and the WebSocket pool is only checked up to the point
// where it would connect.
const sent: string[] = [];
const URL = 'postgres://user:pw@db.example.test/app';
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const BOUND = 'SELECT name FROM users WHERE name = $1';

let app: TestApp;
const sql = neon(URL);
const guarded = guard(neon(URL));
const pool = new Pool({ connectionString: URL });

const rows =
  (go: (value: string) => Promise<unknown>): Handler =>
  async (req, res) => {
    res.end(JSON.stringify(await go(param(req.url, 'v'))));
  };

const routes: Record<string, Handler> = {
  '/query': rows((v) => sql.query(unsafe(v))),
  '/guarded': rows((v) => guarded.query(unsafe(v))),
  '/raw': rows((v) => sql`SELECT name FROM users WHERE ${sql.unsafe(`name = '${v}'`)}`),
  '/transaction': rows((v) => guarded.transaction([sql.query('SELECT 1'), sql.query(unsafe(v))])),
  '/transaction-fn': rows((v) => guarded.transaction((tx) => [tx.query(unsafe(v))])),
  '/transaction-bound': rows((v) => guarded.transaction((tx) => [tx.query(BOUND, [v])])),
  '/then': rows((v) => sql.query(unsafe(v)).then((r) => r)),
  '/pool': rows((v) => pool.query(unsafe(v))),
  '/bound': rows((v) => sql.query(BOUND, [v])),
  '/template': rows((v) => sql`SELECT name FROM users WHERE name = ${v}`),
};

beforeAll(async () => {
  neonConfig.fetchFunction = async (_url: string, init: { body: string }) => {
    sent.push(init.body);
    const one = { command: 'SELECT', fields: [], rows: [], rowCount: 0 };
    const { queries } = JSON.parse(init.body) as { queries?: unknown[] };
    const body = queries ? { results: queries.map(() => one) } : one;
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  };
  app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes);
});

afterAll(async () => {
  await app.server.close();
  await pool.end();
});

describe('@neondatabase/serverless', () => {
  it.each(['/query', '/guarded', '/raw', '/then', '/pool', '/transaction', '/transaction-fn'])(
    'blocks an injection through %s before anything is sent',
    async (path) => {
      sent.length = 0;
      await expectBlocked(app, path, 'sqli.sink');
      expect(sent).toEqual([]);
    },
  );

  it.each(['/bound', '/template', '/transaction-bound'])(
    'sends the same input as a parameter in %s',
    async (path) => {
      sent.length = 0;
      await expectAllowed(app, path, [ATTACK, ...AWKWARD]);
      expect(sent).toHaveLength(AWKWARD.length + 1);
    },
  );

  it('reports both hooks as active, with no internal error', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName['@neondatabase/serverless']).toBe('active');
    expect(byName['guard:neon']).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
