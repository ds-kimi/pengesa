import { neon, neonConfig } from '@neondatabase/serverless';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { guard, setTenant, withoutTenant } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';

// `neon()` sends a query each time its promise is awaited, so one that the
// application keeps in a constant is another call in each request.
const sql = guard(neon('postgres://user:pw@db.example.test/app'));
const ALL = 'SELECT * FROM invoices';
let sent = 0;
let app: TestApp;

const answer =
  (run: (tenant: string) => Promise<unknown>): Handler =>
  async (req, res) => {
    const tenant = param(req.url, 'tenant');
    if (tenant) setTenant(tenant);
    try {
      await run(tenant);
      res.end('ran');
    } catch {
      if (!res.headersSent) res.end('refused');
    }
  };

const kept = { start: sql.query(ALL), admin: sql.query(ALL), batch: sql.query(ALL) };
const values = ['t1'];
const scoped = sql.query(`${ALL} WHERE tenant_id = $1`, values);

beforeAll(async () => {
  neonConfig.fetchFunction = async (_url: string, init: { body: string }) => {
    sent++;
    const one = { command: 'SELECT', fields: [], rows: [], rowCount: 0 };
    const { queries } = JSON.parse(init.body) as { queries?: unknown[] };
    return Response.json(queries ? { results: queries.map(() => one) } : one);
  };
  const tenant = { column: 'tenant_id' };
  app = await startApp(
    { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant },
    {
      '/start': answer(() => kept.start as unknown as Promise<unknown>),
      '/admin': answer((tenant) => {
        const run = async () => await kept.admin;
        return tenant ? run() : withoutTenant(run);
      }),
      '/batch': answer(() => sql.transaction([kept.batch])),
      '/scoped': answer((tenant) => {
        values[0] = tenant === 't3' ? 't1' : tenant;
        return scoped as unknown as Promise<unknown>;
      }),
    },
  );
});

afterAll(() => app.server.close());

beforeEach(() => {
  sent = 0;
});

const statuses = async (...paths: string[]) => {
  const all: number[] = [];
  for (const path of paths) all.push((await app.get(path)).status);
  return all;
};

it('checks a query of neon() kept from an earlier request for the request that awaits it', async () => {
  expect(await statuses('/start', '/start?tenant=t1')).toEqual([200, 403]);
  expect(await statuses('/batch', '/batch?tenant=t1')).toEqual([200, 403]);
  expect(await statuses('/scoped?tenant=t1', '/scoped?tenant=t2')).toEqual([200, 200]);
  expect(await statuses('/scoped?tenant=t3')).toEqual([403]);
  expect(sent).toBe(4);
});

it('does not refuse one everywhere because one request had no right to it', async () => {
  expect(await statuses('/admin?tenant=t1', '/admin', '/admin?tenant=t1')).toEqual([403, 200, 403]);
  expect(sent).toBe(1);
});

it('leaves the error of a query that cannot be built to the driver', async () => {
  const nested = sql`${ALL} WHERE id = ${sql.query('SELECT $1', [1])}`;
  const told = nested.catch((error: Error) => error.message);
  await expect(told).resolves.toContain('not composable');
});
