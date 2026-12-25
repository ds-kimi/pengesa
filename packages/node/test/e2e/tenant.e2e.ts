import { and, eq } from 'drizzle-orm';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import pg from 'pg';
import postgres from 'postgres';
import postgres3 from 'postgres3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { guard, setTenant, withoutTenant } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';

const SEED = `
  CREATE TABLE invoices (id int, tenant_id text);
  INSERT INTO invoices VALUES (1, 't1'), (2, 't2');
`;
const invoices = pgTable('invoices', { id: integer('id'), tenantId: text('tenant_id') });

let app: TestApp;
let stop = () => {};
let sql: postgres.Sql;
let old: postgres3.Sql;
let pool: pg.Pool;

// Each route runs for tenant t1 and asks for the invoice named by `?t=`.
const as =
  (run: (tenant: string) => PromiseLike<unknown>): Handler =>
  async (req, res) => {
    setTenant('t1');
    const tenant = new URL(req.url ?? '/', 'http://x').searchParams.get('t') ?? 't1';
    res.end(JSON.stringify(await run(tenant)));
  };
const pgRows = async (text: string, values: unknown[]) => (await pool.query(text, values)).rows;

const routes: Record<string, Handler> = {
  '/pg': as((t) => pgRows('SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2', [1, t])),
  '/pg-leak': as(() => pgRows('SELECT * FROM invoices WHERE id = $1', [1])),
  '/pg-insert': as((t) => pgRows('INSERT INTO invoices (id, tenant_id) VALUES ($1, $2)', [3, t])),
  '/tagged': as((t) => sql`SELECT * FROM invoices WHERE id = ${1} AND tenant_id = ${t}`),
  '/v3-tagged': as((t) => old`SELECT * FROM invoices WHERE id = ${1} AND tenant_id = ${t}`),
  '/drizzle': as((t) =>
    drizzle(sql)
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, 1), eq(invoices.tenantId, t))),
  ),
  '/drizzle-leak': as(() => drizzle(sql).select().from(invoices).where(eq(invoices.id, 1))),
  '/admin': as(() => withoutTenant(async () => await sql`SELECT * FROM invoices`)),
  '/cte': as(() => sql`WITH x AS (SELECT 1) SELECT * FROM invoices`),
};

describe.skipIf(!postgresAvailable())('tenant isolation against a real Postgres', () => {
  beforeAll(async () => {
    const db = await startPostgres(SEED);
    stop = db.stop;
    const config = { column: 'tenant_id', tables: ['invoices'] };
    app = await startApp(
      { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant: config },
      routes,
    );
    sql = postgres(db.url, { max: 2, onnotice: () => {} });
    old = guard(postgres3(db.url, { max: 2, onnotice: () => {} }));
    pool = new pg.Pool({ connectionString: db.url, max: 2 });
  });

  afterAll(async () => {
    await app?.server.close();
    await sql?.end({ timeout: 1 });
    await old?.end({ timeout: 1 });
    await pool?.end();
    stop();
  });

  beforeEach(() => {
    app.events.length = 0;
  });

  it.each(['/pg', '/pg-insert', '/tagged', '/v3-tagged', '/drizzle', '/admin'])(
    'lets %s through for its own tenant',
    async (path) => {
      const res = await app.get(path);
      expect([path, res.status, app.events]).toEqual([path, 200, []]);
    },
  );

  it.each(['/pg', '/pg-insert', '/tagged', '/v3-tagged', '/drizzle'])(
    'blocks %s bound to another tenant',
    async (path) => {
      const res = await app.get(`${path}?t=t2`);
      expect([path, res.status]).toEqual([path, 403]);
      expect(app.events[0]?.findings[0]?.ruleId).toBe('tenant.sink');
    },
  );

  it.each(['/pg-leak', '/drizzle-leak'])('blocks %s, which has no tenant filter', async (path) => {
    expect((await app.get(path)).status).toBe(403);
  });

  it('reports a CTE as unsure and runs it', async () => {
    const res = await app.get('/cte');
    expect(res.status).toBe(200);
    expect(app.events[0]?.findings[0]?.action).toBe('flag');
  });
});
