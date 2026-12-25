import { type AddressInfo, connect } from 'node:net';
import { neonConfig, Pool, type PoolClient } from '@neondatabase/serverless';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { setTenant } from '../../src/index.ts';
import { protectionReport } from '../../src/tenant/protection/tell/report.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';

const SEED = `
  CREATE TABLE invoices (id int, tenant_id text);
  INSERT INTO invoices SELECT n, 't' || (n % 5) FROM generate_series(0, 49) n;
  ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
  CREATE POLICY own ON invoices USING (tenant_id = current_setting('app.tenant_id', true));
  CREATE TABLE plans (id int);
  CREATE ROLE app LOGIN PASSWORD 'pw';
  GRANT SELECT ON invoices, plans TO app;
`;
const READ = 'SELECT tenant_id FROM invoices';

let app: TestApp;
let pool: Pool;
let stop = () => {};
const proxy = new WebSocketServer({ port: 0, host: '127.0.0.1' });

type Work = (client: PoolClient, tenant: string) => Promise<unknown>;

/** Runs `work` in a transaction that is told the tenant, or `told`. */
const scoped =
  (work: Work, told?: string): Work =>
  async (client, tenant) => {
    await client.query('BEGIN');
    try {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [told ?? tenant]);
      return await work(client, tenant);
    } finally {
      await client.query('COMMIT');
    }
  };

const rows: Work = async (client) => (await client.query(READ)).rows;

const route =
  (work: Work): Handler =>
  async (req, res) => {
    const tenant = param(req.url, 't') || 't1';
    setTenant(tenant);
    const client = await pool.connect();
    const said = await work(client, tenant).catch(() => 'failed');
    client.release();
    if (!res.headersSent) res.end(JSON.stringify(said));
  };

const reasons = () => app.events.flatMap((e) => e.findings.map((f) => f.reason));

describe.skipIf(!postgresAvailable())('tenant.setting on Neon over WebSocket', () => {
  beforeAll(async () => {
    const db = await startPostgres(SEED);
    stop = db.stop;
    // What the proxy of Neon does: the bytes of a socket, in the messages of another.
    proxy.on('connection', (socket) => {
      const server = connect(Number(new URL(db.url).port), '127.0.0.1');
      server.on('data', (bytes) => socket.send(bytes));
      server.on('close', () => socket.close());
      server.on('error', () => socket.close());
      socket.on('message', (bytes: Buffer) => server.write(bytes));
      socket.on('close', () => server.destroy());
    });
    const { port } = proxy.address() as AddressInfo;
    Object.assign(neonConfig, { wsProxy: () => `127.0.0.1:${port}/`, useSecureWebSocket: false });
    neonConfig.pipelineConnect = false;
    const tenant = { setting: 'app.tenant_id' };
    app = await startApp(
      { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant },
      {
        '/right': route(scoped(rows)),
        '/never': route(rows),
        '/other': route(scoped(rows, 't2')),
        '/after': route(async (c, t) => [await scoped(rows)(c, t), await rows(c, t)]),
        '/plans': route(scoped((c) => c.query('SELECT * FROM plans'))),
      },
    );
    pool = new Pool({ connectionString: db.url.replace('postgres:pw@', 'app:pw@'), max: 3 });
  });

  beforeEach(() => {
    app.events.length = 0;
  });

  afterAll(async () => {
    await pool?.end();
    await app?.server.close();
    // `end` of Neon does not wait for its sockets, and one that sees Postgres stop throws.
    await new Promise((resolve) => proxy.close(resolve));
    stop();
    expect(app.errors).toEqual([]);
  });

  it.each([
    ['/never', 'is not set on this connection'],
    ['/other', 'holds another tenant'],
    ['/after', 'a transaction that has ended'],
  ])('refuses a wrong query: %s', async (path, reason) => {
    expect((await app.get(path)).status).toBe(403);
    expect(reasons()).toEqual([expect.stringContaining(reason)]);
  });

  it('reports nothing on 300 right requests, 10 at once on 3 connections', async () => {
    const bad: unknown[] = [];
    const worker = async (_: unknown, start: number) => {
      for (let n = start; n < 300; n += 10) {
        const body = await (await app.get(`/right?t=t${n % 5}`)).text();
        const found = JSON.parse(body) as { tenant_id: string }[];
        if (found.length !== 10 || found.some((r) => r.tenant_id !== `t${n % 5}`)) bad.push(body);
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
    expect([bad, reasons()]).toEqual([[], []]);
  });

  it('asks whether row-level security is on, through the same pool', async () => {
    for (let i = 0; i < 60 && !protectionReport()?.[0]?.role; i++) {
      await app.get('/right');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(protectionReport()).toEqual([
      { role: 'app', held: ['invoices'], problems: [], unverified: [] },
    ]);
  });

  it('refuses a table whose row-level security is off, once that is known', async () => {
    expect((await app.get('/plans')).status).toBe(403);
    expect(reasons()).toEqual([expect.stringContaining('row-level security is off on plans')]);
  });
});
