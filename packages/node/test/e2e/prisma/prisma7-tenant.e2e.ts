import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../../tests/support/postgres.ts';
import { setTenant } from '../../../src/index.ts';
import { startApp, type TestApp } from '../../support/app.ts';
import type { Handler } from '../../support/server.ts';
import { type Client, type Installed, installPrisma, SEED } from './support/target.ts';

const RLS = `
  ${SEED.join(';')};
  ALTER TABLE users ENABLE ROW LEVEL SECURITY;
  CREATE POLICY own ON users USING (name = current_setting('app.tenant_id', true));
  CREATE ROLE app LOGIN PASSWORD 'pw';
  GRANT SELECT ON users, posts TO app;
`;

let app: TestApp;
let installed: Installed;
let db: Client;
let stop = () => {};

const as =
  (work: () => Promise<unknown>): Handler =>
  async (_req, res) => {
    setTenant('ada');
    const rows = await work().catch(() => 'failed');
    if (!res.headersSent) res.end(JSON.stringify(rows));
  };

const reading = (tenant: string) =>
  db.$transaction(async (tx: Client) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant}, true)`;
    return tx.user.findMany({ select: { name: true } });
  });

const routes: Record<string, Handler> = {
  '/right': as(() => reading('ada')),
  '/other': as(() => reading('select')),
  '/none': as(() => db.user.findMany()),
};

describe.skipIf(!postgresAvailable())('tenant.setting on Prisma 7, pg', () => {
  beforeAll(async () => {
    installed = await installPrisma({ prisma: 7, provider: 'postgresql', adapter: 'pg' });
    const server = await startPostgres(RLS);
    stop = server.stop;
    app = await startApp(
      {
        mode: 'block',
        rules: { 'tenant.sink': 'block' },
        tenant: { setting: 'app.tenant_id', tables: ['users'] },
      },
      routes,
      { root: installed.root },
    );
    db = installed.connect(server.url.replace('postgres:pw@', 'app:pw@'));
  });

  afterAll(async () => {
    await app?.server.close();
    await db?.$disconnect();
    installed?.remove();
    stop();
  });

  beforeEach(() => {
    app.events.length = 0;
  });

  it('lets the tenant of the request through, 50 at once', async () => {
    const all = await Promise.all(Array.from({ length: 50 }, () => app.get('/right')));
    const bodies = await Promise.all(all.map((res) => res.text()));
    expect(new Set(bodies)).toEqual(new Set(['[{"name":"ada"}]']));
    expect(app.events).toEqual([]);
  });

  it.each(['/other', '/none'])('refuses %s', async (path) => {
    expect((await app.get(path)).status).toBe(403);
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['tenant.sink']);
    expect(app.errors).toEqual([]);
  });
});
