import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { setTenant } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';

// The packages that read a result in pieces, and the client on libpq, installed
// as an application would.
const PACKAGES = ['pg@8', 'pg-cursor@2', 'pg-query-stream@4', 'pg-copy-streams@7', 'pg-native@3'];
const SEED = `
  CREATE TABLE invoices (id int, tenant_id text);
  INSERT INTO invoices SELECT n, 't' || (n % 2) FROM generate_series(1, 400) n;
  ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
  CREATE POLICY own ON invoices USING (tenant_id = current_setting('app.tenant_id', true));
  CREATE ROLE app LOGIN PASSWORD 'pw';
  GRANT SELECT ON invoices TO app;
`;
const READ = 'SELECT id FROM invoices';

type Query = string | pg.Submittable;
type Read = (client: pg.Client) => Promise<number>;

let app: TestApp;
let stop = () => {};
let root = '';
let clients: Record<string, pg.Client>;
let reads: Record<string, Read>;

const countOf = async (rows: AsyncIterable<unknown>) => {
  let count = 0;
  for await (const _ of rows) count++;
  return count;
};

function readsOf(load: NodeJS.Require): Record<string, Read> {
  const [Cursor, Stream, copy] = ['pg-cursor', 'pg-query-stream', 'pg-copy-streams'].map(load);
  return {
    text: async (c) => (await c.query(READ)).rows.length,
    cursor: async (c) => {
      const cursor = c.query(new Cursor(READ));
      const rows = [...(await cursor.read(150)), ...(await cursor.read(150))];
      await cursor.close();
      return rows.length;
    },
    stream: async (c) => countOf(c.query(new Stream(READ, [], { batchSize: 50 }))),
    copy: async (c) => {
      const chunks: Buffer[] = [];
      for await (const chunk of c.query(copy.to(`COPY (${READ}) TO STDOUT`))) chunks.push(chunk);
      return Buffer.concat(chunks).toString().trim().split('\n').length;
    },
  };
}

/** Reads in a transaction, after it when `late`, or in one that `set_config` never saw. */
const route: Handler = async (req, res) => {
  setTenant('t1');
  const [client, read] = [clients[param(req.url, 'on')], reads[param(req.url, 'read')]];
  if (!client || !read) return void res.end('no such test');
  const own = param(req.url, 'as') || 't1';
  const send = (sql: Query, values?: unknown[]) => client.query(sql as string, values);
  let said: unknown;
  try {
    await send('BEGIN');
    await send("SELECT set_config('app.tenant_id', $1, true)", [own]);
    if (param(req.url, 'late')) await send('COMMIT');
    said = await read(client);
    // The next text on the connection must find what it holds.
    said = [said, (await client.query(READ)).rows.length];
  } catch (error) {
    said = String(error);
  } finally {
    await send('ROLLBACK');
  }
  if (!res.headersSent) res.end(JSON.stringify(said));
};

describe.skipIf(!postgresAvailable())('tenant.setting on cursors, streams and pg.native', () => {
  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'pengesa-streams-'));
    writeFileSync(join(root, 'package.json'), '{"private":true}');
    const args = ['install', '--no-audit', '--no-fund', '--prefer-offline', ...PACKAGES];
    // `npm` is a `.cmd` file on Windows, which only a shell starts.
    const shell = process.platform === 'win32';
    execFileSync('npm', args, { cwd: root, stdio: 'pipe', shell });
    const db = await startPostgres(SEED);
    stop = db.stop;
    const config = { setting: 'app.tenant_id' };
    app = await startApp(
      { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant: config },
      { '/': route },
      { root },
    );
    const load = createRequire(join(root, 'package.json'));
    reads = readsOf(load);
    const driver = load('pg') as typeof pg;
    const connectionString = db.url.replace('postgres:pw@', 'app:pw@');
    const native = driver.native as typeof pg | null;
    clients = { pg: new driver.Client({ connectionString }) };
    if (native) clients.native = new native.Client({ connectionString });
    for (const client of Object.values(clients)) await client.connect();
  });

  afterAll(async () => {
    await app?.server.close();
    for (const client of Object.values(clients ?? {})) await client.end();
    stop();
    rmSync(root, { recursive: true, force: true });
  });

  beforeEach(() => {
    app.events.length = 0;
  });

  it.each([
    ['pg', 'text', 200],
    ['pg', 'cursor', 200],
    ['pg', 'stream', 200],
    ['pg', 'copy', 200],
    ['native', 'text', 200],
  ])('checks a read on %s by %s', async (on, read, count) => {
    if (!clients[on]) return;
    const get = async (more: string) => {
      const res = await app.get(`/?on=${on}&read=${read}${more}`);
      return [res.status, res.status === 200 && (await res.json())];
    };
    expect(await get('')).toEqual([200, [count, count]]);
    expect(app.events).toEqual([]);
    expect((await get('&as=t2'))[0]).toBe(403);
    expect((await get('&late=1'))[0]).toBe(403);
    expect(app.events).toHaveLength(2);
    expect(await get('')).toEqual([200, [count, count]]);
    expect(app.errors).toEqual([]);
  });
});
