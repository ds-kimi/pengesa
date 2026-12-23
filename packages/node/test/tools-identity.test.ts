import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  currentContext,
  guard,
  guardJob,
  guardTool,
  setTenant,
  setUser,
  withoutTenant,
} from '../src/index.ts';
import { startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

// A tool called while a request is served works for the user and the tenant of
// that request: without the guard its queries were held to them.

let app: TestApp;
let db: Database.Database;

const all = () => db.prepare('SELECT * FROM notes').all().length;
const own = () => db.prepare("SELECT * FROM notes WHERE tenant_id = 't1'").all().length;
const who = () => [currentContext()?.user?.id, currentContext()?.tenant].join();

const inTenant =
  (run: () => unknown): Handler =>
  async (_req, res) => {
    await setUser({ id: 'ann' });
    setTenant('t1');
    res.end(String(await run()));
  };

const nested = guardTool('outer', () => guardTool('inner', all)());
const parts = guardTool('parts', async function* () {
  yield 'start';
  yield all();
});

const routes: Record<string, Handler> = {
  '/all': inTenant(guardTool('all', all)),
  '/own': inTenant(guardTool('own', own)),
  '/nested': inTenant(nested),
  '/parts': inTenant(async () => {
    for await (const _ of parts());
  }),
  '/on-purpose': inTenant(() => withoutTenant(guardTool('all', all))),
  '/changed': inTenant(() => {
    guardTool('other', () => setTenant('t2'))();
    return who();
  }),
  '/who': inTenant(guardTool('who', who)),
  '/job': inTenant(guardJob('who', who)),
};

beforeAll(async () => {
  const tenant = { column: 'tenant_id' };
  app = await startApp({ mode: 'block', tenant, rules: { 'tenant.sink': 'block' } }, routes);
  db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE notes (tenant_id TEXT); INSERT INTO notes VALUES ('t1'), ('t2')");
});

afterAll(async () => {
  await app.server.close();
  db.close();
});

describe('who a tool works for', () => {
  it.each(['/all', '/nested', '/parts'])('holds the queries of %s to the tenant', async (path) => {
    app.events.length = 0;
    await app.get(path);
    expect(app.events.flatMap((e) => e.findings.map((f) => f.ruleId))).toEqual(['tenant.sink']);
    expect(app.events[0]?.request.method).toBe('JOB');
  });

  it('lets through a query of the tenant, and one made on purpose for all', async () => {
    expect(await (await app.get('/own')).text()).toBe('1');
    expect(await (await app.get('/on-purpose')).text()).toBe('2');
  });

  it('knows the user too, and changes neither for the request', async () => {
    expect(await (await app.get('/who')).text()).toBe('ann,t1');
    expect(await (await app.get('/changed')).text()).toBe('ann,t1');
  });

  it('is not so for a job, which a queue may run for anybody', async () => {
    expect(await (await app.get('/job')).text()).toBe(',');
  });
});
