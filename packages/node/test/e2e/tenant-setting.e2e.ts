import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { guard, setTenant, withoutTenant } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';

const SEED = `
  CREATE TABLE invoices (id int, tenant_id text);
  INSERT INTO invoices SELECT n, 't' || (n % 5) FROM generate_series(0, 49) n;
  ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
  CREATE POLICY own ON invoices USING (tenant_id = current_setting('app.tenant_id', true));
  CREATE ROLE app LOGIN PASSWORD 'pw';
  GRANT SELECT, INSERT, UPDATE, DELETE ON invoices TO app;
`;
const invoices = pgTable('invoices', { id: integer('id'), tenantId: text('tenant_id') });
const SET = "SELECT set_config('app.tenant_id', $1, true)";
const READ = 'SELECT tenant_id FROM invoices';

type Rows = { tenant_id: string }[];
type Work = (client: pg.PoolClient, tenant: string) => Promise<unknown>;

let app: TestApp;
let stop = () => {};
let url = '';
let pool: pg.Pool;
let early: pg.Client;

/** Runs `work` on a client of the pool, given back as it is left. */
async function onClient(tenant: string, work: Work, from = pool): Promise<unknown> {
  const client = await from.connect();
  try {
    return await work(client, tenant);
  } finally {
    client.release();
  }
}

/** Runs `work` in a transaction that has the tenant. */
const scoped =
  (work: Work): Work =>
  async (client, tenant) => {
    await client.query('BEGIN');
    try {
      await client.query(SET, [tenant]);
      const result = await work(client, tenant);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  };

/** A query object of the application, read in batches as `pg-cursor` does. */
const queryObject = (client: pg.PoolClient, sql: string) =>
  new Promise<Rows>((resolve, reject) => {
    const query = client.query(new pg.Query<{ tenant_id: string }>(sql));
    const rows: Rows = [];
    query.on('row', (row) => void rows.push(row));
    query.on('error', reject);
    query.on('end', () => resolve(rows));
  });

const byCallback = (client: pg.PoolClient, sql: string) =>
  new Promise<Rows>((resolve, reject) => {
    client.query(sql, (error: Error | null, result: pg.QueryResult) =>
      error ? reject(error) : resolve(result.rows),
    );
  });

const rowsOf = async (client: pg.PoolClient, sql = READ) => (await client.query(sql)).rows;

const right: Record<string, Work> = {
  plain: scoped((c) => rowsOf(c)),
  'subquery, CTE and union': scoped((c) =>
    rowsOf(c, `WITH a AS (${READ}) SELECT * FROM a WHERE EXISTS (${READ}) UNION ALL ${READ}`),
  ),
  named: scoped(async (c) => (await c.query({ name: 'read', text: READ, values: [] })).rows),
  callback: scoped((c) => byCallback(c, READ)),
  'query object': scoped((c) => queryObject(c, READ)),
  'not awaited': async (c, tenant) => {
    const all = [c.query('BEGIN'), c.query(SET, [tenant]), c.query(READ), c.query('COMMIT')];
    return (await Promise.all(all))[2]?.rows;
  },
  savepoint: scoped(async (c) => {
    await c.query('SAVEPOINT s');
    await c.query('SELECT 1 / 0').catch(() => {});
    await c.query('ROLLBACK TO s');
    return rowsOf(c);
  }),
  'session value': async (c, tenant) => {
    await c.query("SELECT set_config('app.tenant_id', $1, false)", [tenant]);
    const rows = await rowsOf(c);
    await c.query('RESET app.tenant_id');
    return rows;
  },
  'one text': async (c, tenant) => {
    const text = `BEGIN; SET LOCAL app.tenant_id = '${tenant}'; ${READ}; COMMIT`;
    return ((await c.query(text)) as unknown as pg.QueryResult[])[2]?.rows;
  },
  'write, then a failure': async (c, tenant) => {
    const write = scoped(async () => {
      await c.query('INSERT INTO invoices VALUES (99, $1)', [tenant]);
      await c.query('SELECT 1 / 0');
    });
    await write(c, tenant).catch(() => {});
    return scoped((again) => rowsOf(again))(c, tenant);
  },
};
const names = Object.keys(right);

const wrong: Record<string, Work> = {
  'never set': (c) => rowsOf(c),
  'another tenant': (c) => scoped((own) => rowsOf(own))(c, 't2'),
  'local outside a transaction': async (c, tenant) => {
    await c.query(SET, [tenant]);
    return rowsOf(c);
  },
  'after the commit': async (c, tenant) => {
    await scoped((own) => rowsOf(own))(c, tenant);
    return rowsOf(c);
  },
  'set on another client': async (c, tenant) =>
    onClient(tenant, async (other) => {
      await other.query('BEGIN');
      await other.query(SET, [tenant]);
      try {
        return await rowsOf(c);
      } finally {
        await other.query('ROLLBACK');
      }
    }),
  'rolled back': async (c, tenant) => {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.tenant_id', $1, false)", [tenant]);
    await c.query('ROLLBACK');
    return rowsOf(c);
  },
  'commit of a failure': async (c, tenant) => {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.tenant_id', $1, false)", [tenant]);
    await c.query('SELECT 1 / 0').catch(() => {});
    await c.query('COMMIT');
    return rowsOf(c);
  },
  'by the pool': () => pool.query(READ),
  callback: (c) => byCallback(c, READ),
  'query object': async (c) => queryObject(c, READ),
};

const handler =
  (work: (tenant: string, name: string) => Promise<unknown>): Handler =>
  async (req, res) => {
    const tenant = param(req.url, 't') || 't1';
    setTenant(tenant);
    const rows = await work(tenant, param(req.url, 'name')).catch(() => 'failed');
    if (!res.headersSent) res.end(JSON.stringify(rows ?? null));
  };

const routes: Record<string, Handler> = {
  '/right': handler((t, name) => onClient(t, right[name] as Work)),
  '/wrong': handler((t, name) => onClient(t, wrong[name] as Work)),
  '/keep': handler((t) =>
    onClient(t, (c) => c.query("SELECT set_config('app.tenant_id', $1, false)", [t])),
  ),
  '/read': handler(() => pool.query(READ).then(({ rows }) => rows)),
  '/early': handler(() => early.query(READ)),
  '/early-right': handler((t) => scoped((c) => rowsOf(c))(early as pg.PoolClient, t)),
  '/admin': handler(() => withoutTenant(() => pool.query(READ).then(({ rows }) => rows))),
  '/drizzle': handler((t) =>
    drizzle(pool).transaction(async (tx) => {
      await tx.execute(`SELECT set_config('app.tenant_id', '${t}', true)`);
      const rows = await tx.select().from(invoices);
      return rows.map(({ tenantId }) => ({ tenant_id: tenantId }));
    }),
  ),
  '/drizzle-wrong': handler(() => drizzle(pool).select().from(invoices).where(eq(invoices.id, 1))),
};

const reasons = () => app.events.flatMap((e) => e.findings.map((f) => f.reason));
const get = async (path: string) => {
  const res = await app.get(path);
  return { status: res.status, body: await res.text() };
};

describe.skipIf(!postgresAvailable())('tenant.setting on pg, with row-level security', () => {
  beforeAll(async () => {
    const db = await startPostgres(SEED);
    stop = db.stop;
    url = db.url.replace('postgres:pw@', 'app:pw@');
    early = new pg.Client({ connectionString: url });
    await early.connect();
    const config = { setting: 'app.tenant_id' };
    app = await startApp(
      { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant: config },
      routes,
    );
  });

  beforeEach(() => {
    app.events.length = 0;
    pool = new pg.Pool({ connectionString: url, max: 3 });
  });

  afterEach(async () => {
    await pool.end();
    expect(app.errors).toEqual([]);
  });

  afterAll(async () => {
    await app?.server.close();
    await early?.end();
    stop();
  });

  it.each([...names])('lets a right request through: %s', async (name) => {
    const { status, body } = await get(`/right?name=${encodeURIComponent(name)}`);
    expect([status, reasons()]).toEqual([200, []]);
    const rows = JSON.parse(body) as Rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.tenant_id))).toEqual(new Set(['t1']));
  });

  it.each(Object.keys(wrong))('refuses a wrong one: %s', async (name) => {
    const { status } = await get(`/wrong?name=${encodeURIComponent(name)}`);
    expect([status, app.events.length]).toEqual([403, 1]);
    expect(app.events[0]?.findings[0]?.ruleId).toBe('tenant.sink');
  });

  it('says why the setting is empty', async () => {
    await get('/wrong?name=never%20set');
    await get('/wrong?name=after%20the%20commit');
    expect(reasons()[0]).toContain('app.tenant_id is not set on this connection (');
    expect(reasons()[1]).toContain('a transaction that has ended');
  });

  it('refuses the value an earlier request left on a pooled connection', async () => {
    await pool.end();
    pool = new pg.Pool({ connectionString: url, max: 1 });
    await get('/keep?t=t2');
    expect((await get('/read?t=t2')).status).toBe(200);
    expect((await get('/read?t=t1')).status).toBe(403);
    expect(reasons()).toEqual([expect.stringContaining('holds another tenant')]);
  });

  it('follows Drizzle, and leaves withoutTenant alone', async () => {
    const { status, body } = await get('/drizzle');
    expect([status, reasons()]).toEqual([200, []]);
    expect((JSON.parse(body) as Rows).length).toBeGreaterThan(0);
    expect(await get('/admin')).toEqual({ status: 200, body: '[]' });
    expect((await get('/drizzle-wrong')).status).toBe(403);
  });

  it('says once each what a second hook on the same pool sees', async () => {
    await pool.query('SELECT 1');
    guard(pool);
    expect((await get('/right?name=plain')).status).toBe(200);
    expect((await get('/read')).status).toBe(403);
    expect(app.events).toHaveLength(1);
  });

  it('is unsure of a connection older than pengesa, until it is told', async () => {
    expect((await get('/early')).status).toBe(200);
    expect(app.events[0]?.findings[0]).toMatchObject({ action: 'flag' });
    expect(reasons()[0]).toContain('unsure: what app.tenant_id holds');
    app.events.length = 0;
    expect((await get('/early-right')).status).toBe(200);
    expect(app.events).toEqual([]);
  });

  it('reports nothing on 1,000 right requests, 20 at once on 3 connections', async () => {
    let next = 0;
    const bad: unknown[] = [];
    const worker = async () => {
      while (next < 1000) {
        const n = next++;
        const name = names[n % names.length] as string;
        const tenant = `t${n % 5}`;
        const path = n % 7 ? `/right?name=${encodeURIComponent(name)}&` : '/drizzle?';
        const { status, body } = await get(`${path}t=${tenant}`);
        const own =
          status === 200 && (JSON.parse(body) as Rows).every((r) => r.tenant_id === tenant);
        if (!own || body === '[]') bad.push([n, name, status, body]);
      }
    };
    await Promise.all(Array.from({ length: 20 }, worker));
    expect([bad, reasons()]).toEqual([[], []]);
  });
});
