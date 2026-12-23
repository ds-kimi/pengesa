import { type Detector, defineDetector, sharedState, VERSION } from '@pengesa/core';
import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';
import { guard, setTenant, setUser, withoutTenant } from '../src/index.ts';
import { startApp, type TestApp } from './support/app.ts';

// A query an ORM is sending is not looked at again in the driver under it.
// Here is what must not be taken for that query while it is on its way.

class Prisma {
  readonly _activeProvider = 'sqlite';
  /** Lets the calls under way end. */
  release = () => {};
  readonly held = new Promise<void>((resolve) => {
    this.release = resolve;
  });
  $transaction() {}
  _request(call: { args: unknown[] }): Promise<unknown> {
    if (call.args[0] === 'throws') throw new Error('no engine');
    return this.held.then(() => call.args);
  }
  $queryRawUnsafe(...args: unknown[]) {
    return this._request({ action: 'queryRaw', clientMethod: '$queryRawUnsafe', args } as never);
  }
}

const sqlite = guard(new Database(':memory:'));
sqlite.exec('CREATE TABLE invoices (tenant_id TEXT, n INT)');
const ALL = 'SELECT * FROM invoices';
const BY = 'SELECT * FROM invoices WHERE n = ?';

let app: TestApp;
afterEach(async () => {
  await app.server.close();
  sharedState(VERSION).slots.clear();
});

/** What each call of `work` came to, in a request of the tenant `t1`. */
async function serve(work: (db: Prisma) => unknown[], detectors: Detector[] = []) {
  const db = guard(new Prisma());
  let got: string[] = [];
  const tenant = { column: 'tenant_id', tables: ['invoices'] };
  const handler = async (_: unknown, res: { end(): void }) => {
    if (!detectors.length) setTenant('t1');
    const calls = work(db);
    db.release();
    got = (await Promise.allSettled(calls)).map(({ status }) => status);
    res.end();
  };
  const own = Object.fromEntries(detectors.map(({ id }) => [id, 'block' as const]));
  const rules = { 'tenant.sink': 'block', ...own } as const;
  app = await startApp({ mode: 'block', rules, tenant }, { '/': handler }, { detectors });
  await app.get('/');
  return got;
}

const attempt = (call: () => unknown) => new Promise((resolve) => resolve(call()));

/** Refuses a query unless `asked` says it may run. */
const asks = (asked: Detector<'sql'>['check']) =>
  defineDetector({ id: 'app.asks', on: 'sql', why: 'a test', check: asked });

it('checks the tenant of a query sent again while it runs for all tenants', async () => {
  const got = await serve((db) => [
    withoutTenant(() => db.$queryRawUnsafe(ALL)),
    db.$queryRawUnsafe(ALL),
    attempt(() => sqlite.prepare(ALL)),
  ]);
  expect(got).toEqual(['fulfilled', 'rejected', 'rejected']);
});

it('shows a detector each list of values, not the first alone', async () => {
  const only1 = asks(({ call }) =>
    JSON.stringify(call.values).includes('2') ? { reason: 'not yours' } : undefined,
  );
  const got = await serve(
    (db) => [[1], [2]].map((ids) => attempt(() => db.$queryRawUnsafe(BY, ids))),
    [only1],
  );
  expect(got).toEqual(['fulfilled', 'rejected']);
});

it('asks a detector again for another user', async () => {
  const notBob = asks(({ user }) => (user === 'bob' ? { reason: 'not for bob' } : undefined));
  const work = (db: Prisma) => {
    setUser({ id: 'ann' });
    const first = db.$queryRawUnsafe(ALL);
    setUser({ id: 'bob' });
    return [first, attempt(() => sqlite.prepare(ALL).all())];
  };
  expect(await serve(work, [notBob])).toEqual(['fulfilled', 'rejected']);
});

it('forgets a query that the ORM threw on', async () => {
  let shown = 0;
  const counts = asks(() => void shown++);
  await serve(
    (db) => [
      attempt(() => db.$queryRawUnsafe('throws')),
      attempt(() => sqlite.prepare('throws')),
      attempt(() => sqlite.exec('throws')),
    ],
    [counts],
  );
  expect(shown).toBe(2);
});

it('shows a detector the values that `bind()` fixed', async () => {
  const seen: unknown[] = [];
  const keeps = asks(({ call }) => void seen.push(call.values));
  await serve(
    () => [
      attempt(() => sqlite.prepare(BY).bind(7).all()),
      attempt(() => sqlite.prepare(BY).all(8)),
    ],
    [keeps],
  );
  expect(seen).toEqual([[7], [8]]);
});
