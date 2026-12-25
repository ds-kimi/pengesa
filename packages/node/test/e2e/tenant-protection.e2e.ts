import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { setTenant } from '../../src/index.ts';
import { state } from '../../src/runtime/runtime.ts';
import { protectionReport } from '../../src/tenant/protection/tell/report.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';

const OWN = "USING (tenant_id = current_setting('app.tenant_id', true))";
const TABLES = 'good unset off nopolicy other func viafunc opened shut parted'.split(' ');
const SEED = `
  CREATE ROLE app LOGIN PASSWORD 'pw';
  CREATE ROLE skips LOGIN PASSWORD 'pw' BYPASSRLS;
  CREATE ROLE keeper LOGIN PASSWORD 'pw';
  CREATE ROLE blind LOGIN PASSWORD 'pw';
  CREATE FUNCTION tenant() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('app.tenant_id', true) $$;
  ${TABLES.map((t) => `CREATE TABLE ${t} (id int, tenant_id text)${t === 'parted' ? ' PARTITION BY LIST (id)' : ''};`).join('\n')}
  CREATE TABLE part PARTITION OF parted FOR VALUES IN (1);
  CREATE TABLE owned (id int, tenant_id text); ALTER TABLE owned OWNER TO keeper;
  CREATE TABLE forced (id int, tenant_id text); ALTER TABLE forced OWNER TO keeper;
  ${[...TABLES, 'owned', 'forced']
    .filter((t) => t !== 'off')
    .map((t) => `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`)
    .join('\n')}
  ALTER TABLE forced FORCE ROW LEVEL SECURITY;
  ${['good', 'parted', 'owned', 'forced', 'opened', 'unset'].map((t) => `CREATE POLICY own ON ${t} ${OWN};`).join('\n')}
  CREATE POLICY every ON opened USING (true);
  CREATE POLICY own ON other USING (tenant_id = current_setting('app.person_id', true));
  CREATE POLICY own ON nopolicy USING (id > 0);
  CREATE POLICY own ON viafunc USING (tenant_id = tenant());
  CREATE POLICY own ON func USING (tenant_id = current_setting('app.' || 'tenant_id', true));
  CREATE VIEW plain AS SELECT * FROM good;
  CREATE VIEW invoker WITH (security_invoker = true) AS SELECT * FROM good;
  CREATE VIEW nested AS SELECT * FROM invoker;
  CREATE VIEW deeper WITH (security_invoker = true) AS SELECT * FROM plain;
  CREATE VIEW heldview AS SELECT * FROM forced; ALTER VIEW heldview OWNER TO keeper;
  CREATE MATERIALIZED VIEW stored AS SELECT * FROM good;
  CREATE SCHEMA side; CREATE TABLE side.off2 (id int, tenant_id text);
  CREATE TABLE side.good (id int, tenant_id text);
  GRANT USAGE ON SCHEMA side TO app;
  GRANT SELECT ON ALL TABLES IN SCHEMA public, side TO app, skips, keeper, blind;
  ALTER DEFAULT PRIVILEGES GRANT SELECT ON TABLES TO app;
  GRANT app TO keeper;
`;

let app: TestApp;
let stop = () => {};
let url = '';
let pool: pg.Pool;
let extra: string[] = [];
let ends: Promise<unknown>[] = [];

const as = (user: string) => url.replace('postgres:pw@', `${user}:pw@`);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A request with a tenant that reads `table` as the app should: the setting, then the query. */
const read: Handler = async (req, res) => {
  setTenant('t1');
  const client = await pool.connect();
  let status = 200;
  try {
    await client.query('BEGIN');
    for (const text of extra) await client.query(text);
    await client.query("SELECT set_config('app.tenant_id', 't1', true)");
    await client.query(`SELECT * FROM ${param(req.url, 'table')}`);
  } catch {
    status = 500;
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
  if (!res.headersSent) res.writeHead(status).end();
};

const reasons = () => app.events.flatMap((e) => e.findings.map((f) => f.reason));
const get = async (table: string) => (await app.get(`/?table=${table}`)).status;
const answered = async () => {
  for (
    let i = 0;
    i < 60 && !protectionReport()?.[0]?.role && !protectionReport()?.[0]?.held.length;
    i++
  )
    await wait(50);
};

/** Uses the pool once for `good`, and waits for the answer of the catalog. */
async function verified(user = 'app', options: pg.PoolConfig = {}): Promise<void> {
  pool = new pg.Pool({ connectionString: as(user), max: 2, ...options });
  expect(await get('good')).toBe(200);
  await answered();
  app.events.length = 0;
}

describe.skipIf(!postgresAvailable())('whether row-level security is on', () => {
  beforeAll(async () => {
    const db = await startPostgres(SEED);
    [stop, url] = [db.stop, db.url];
    const tenant = { setting: 'app.tenant_id' };
    app = await startApp(
      { mode: 'block', rules: { 'tenant.sink': 'block', 'sqli.sink': 'off' }, tenant },
      { '/': read },
    );
  });

  beforeEach(() => {
    state().slots.delete('node.tenant.databases');
    [extra, ends] = [[], []];
    app.events.length = 0;
  });

  afterEach(async () => {
    if (!pool.ending) ends.push(pool.end());
    await Promise.all(ends);
    expect(app.errors).toEqual([]);
  });

  afterAll(async () => {
    await app?.server.close();
    stop();
  });

  it.each([
    'good',
    'public.good',
    'func',
    'viafunc',
    'shut',
    'parted',
    'invoker',
    'nested',
    'heldview',
    'forced',
  ])('says nothing of %s', async (table) => {
    await verified();
    expect([await get(table), reasons()]).toEqual([200, []]);
    expect(protectionReport()?.[0]).toMatchObject({ role: 'app', problems: [], unverified: [] });
  });

  it.each([
    ['off', 'row-level security is off on off'],
    ['side.off2', 'row-level security is off on off2'],
    ['side.good', 'row-level security is off on good'],
    ['part', 'row-level security is off on part'],
  ])('refuses each query on %s', async (table, reason) => {
    await verified();
    expect([await get(table), await get(table)]).toEqual([403, 403]);
    expect(reasons()).toEqual(Array(2).fill(expect.stringContaining(reason)));
    expect(protectionReport()?.[0]?.problems[0]?.repair).toMatch(/^ALTER TABLE .* ENABLE ROW/);
  });

  it.each([
    ['nopolicy', 'no policy of nopolicy reads app.tenant_id'],
    ['other', 'no policy of other reads'],
    ['opened', 'shows every row'],
    ['plain', 'the view plain reads public.good'],
    ['deeper', 'the view deeper reads public.plain'],
    ['stored', 'is a materialized view'],
  ])('tells once, and never refuses, %s', async (table, reason) => {
    await verified();
    expect([await get(table), await get(table)]).toEqual([200, 200]);
    expect(reasons()).toEqual([expect.stringContaining(`unsure: `)]);
    expect(reasons()[0]).toContain(reason);
  });

  it.each([
    ['postgres', 'good', 'is a superuser'],
    ['skips', 'good', 'has BYPASSRLS'],
    ['keeper', 'owned', 'the role of the app owns owned'],
  ])('refuses the role %s on %s', async (user, table, reason) => {
    await verified(user);
    expect(await get(table)).toBe(403);
    expect(reasons()).toEqual([expect.stringContaining(reason)]);
  });

  it('says nothing of an owner that is held by FORCE', async () => {
    await verified('keeper');
    expect([await get('forced'), reasons()]).toEqual([200, []]);
  });

  it('does not judge a role that the app changes', async () => {
    extra = ['SET LOCAL ROLE app'];
    await verified('postgres');
    expect([await get('good'), reasons()]).toEqual([200, []]);
    expect(await get('off')).toBe(403);
    const [report] = protectionReport() ?? [];
    expect(report?.role).toBeUndefined();
    expect(report?.unverified[0]).toContain('changes its role');
  });

  it('follows the search path, and does not guess when the app changes it', async () => {
    await verified('app', { options: '-c search_path=side,public' });
    expect(await get('good')).toBe(403);
    extra = ['SET LOCAL search_path = public'];
    app.events.length = 0;
    expect([await get('good'), reasons()]).toEqual([200, []]);
  });

  it('asks again for a table made since, and for one that was repaired', async () => {
    await verified();
    const owner = new pg.Client({ connectionString: url });
    await owner.connect();
    await owner.query('CREATE TABLE late (id int); CREATE TABLE fixed (id int)');
    const next = () => {
      const { all } = state().slots.get('node.tenant.databases') as {
        all: Map<string, { next: number }>;
      };
      for (const database of all.values()) database.next = 0;
    };
    next();
    expect(await get('late')).toBe(200);
    await wait(400);
    expect([await get('late'), await get('fixed')]).toEqual([403, 403]);
    await owner.query('ALTER TABLE late ENABLE ROW LEVEL SECURITY');
    next();
    expect(await get('late')).toBe(403);
    await wait(400);
    expect(await get('late')).toBe(200);
    await owner.query('DROP TABLE late, fixed');
    await owner.end();
  });

  it('waits its turn when one connection is all there is, and busy', async () => {
    pool = new pg.Pool({ connectionString: as('app'), max: 1 });
    const held = await pool.connect();
    const slow = get('good');
    await wait(300);
    held.release();
    expect(await slow).toBe(200);
    const busy = await pool.connect();
    await wait(300);
    expect(pool.waitingCount).toBe(0);
    expect(protectionReport()?.[0]?.unverified).toEqual([expect.stringContaining('was free')]);
    busy.release();
    await wait(400);
    await get('good');
    await answered();
    expect(protectionReport()?.[0]?.held).toEqual(['good']);
  });

  it('does not wait for a migration that holds the catalog', async () => {
    pool = new pg.Pool({ connectionString: as('app'), max: 1 });
    // The connection keeps the policies of a table it has read.
    await pool.query('SELECT * FROM good');
    const owner = new pg.Client({ connectionString: url });
    await owner.connect();
    await owner.query('BEGIN; LOCK TABLE pg_catalog.pg_policy IN ACCESS EXCLUSIVE MODE');
    expect(await get('good')).toBe(200);
    await wait(150);
    const start = Date.now();
    expect(await get('good')).toBe(200);
    expect(Date.now() - start).toBeLessThan(1000);
    await wait(100);
    expect(protectionReport()?.[0]?.unverified).toEqual([expect.stringContaining('(55P03)')]);
    await owner.query('ROLLBACK');
    await owner.end();
    // The limits went with the query of pengesa.
    const { rows } = await pool.query('SHOW lock_timeout');
    expect(rows).toEqual([{ lock_timeout: '0' }]);
  });

  it('gives up when the pool ends, and when the catalog may not be read', async () => {
    pool = new pg.Pool({ connectionString: as('app'), max: 1 });
    await get('good');
    ends.push(pool.end());
    await wait(300);
    expect(protectionReport()?.[0]?.unverified).toEqual([expect.stringContaining('was free')]);
    state().slots.delete('node.tenant.databases');
    const owner = new pg.Client({ connectionString: url });
    await owner.connect();
    await owner.query('REVOKE SELECT ON pg_catalog.pg_policy FROM PUBLIC');
    pool = new pg.Pool({ connectionString: as('blind'), max: 1 });
    expect(await get('forced')).toBe(200);
    await wait(400);
    expect([await get('forced'), reasons()]).toEqual([200, []]);
    expect(protectionReport()?.[0]?.unverified).toEqual([expect.stringContaining('(42501)')]);
    await owner.query('GRANT SELECT ON pg_catalog.pg_policy TO PUBLIC');
    await owner.end();
  });

  it('is not verified for a client without a pool', async () => {
    const client = new pg.Client({ connectionString: as('app') });
    await client.connect();
    const alone = Object.assign(client, { release: () => {}, connect: async () => client });
    pool = Object.assign(new pg.Pool(), { connect: async () => alone }) as unknown as pg.Pool;
    expect(await get('off')).toBe(200);
    await wait(300);
    expect(protectionReport()?.[0]?.unverified).toEqual([
      expect.stringContaining('without a pool'),
    ]);
    await client.end();
  });
});
