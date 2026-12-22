import { DatabaseSync } from 'node:sqlite';
import Database from 'better-sqlite3';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, setTenant, withoutTenant } from '../src/index.ts';
import { startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const SEED = `
  CREATE TABLE invoices (id INTEGER, tenant_id TEXT);
  CREATE TABLE users (id INTEGER);
  INSERT INTO invoices VALUES (1, 't1'), (2, 't2');
`;
const invoices = sqliteTable('invoices', { id: integer('id'), tenantId: text('tenant_id') });

const ORG = '64b5f0f0f0f0f0f0f0f0f0f0';

class FakeCollection {
  collectionName = 'invoices';
  find(_filter?: object) {
    return { toArray: () => Promise.resolve([]) };
  }
  findOne(_filter?: object) {
    return Promise.resolve(null);
  }
}

let app: TestApp;
let db: Database.Database;
let builtin: DatabaseSync;
let mongo: FakeCollection;
let pool: FakePool;
const tries: unknown[][] = [];

/** The shape `guard()` takes for a `pg` pool. */
class FakePool {
  connect() {}
  query(_text: string, _values: unknown[]) {
    return Promise.resolve('ran');
  }
}

const as =
  (run: () => unknown): Handler =>
  async (req, res) => {
    setTenant('t1');
    res.end(JSON.stringify((await run()) ?? null));
  };

const routes: Record<string, Handler> = {
  '/leak': as(() => db.prepare('SELECT * FROM invoices WHERE id = ?').all(1)),
  '/scoped': as(() =>
    db.prepare('SELECT * FROM invoices WHERE id = ? AND tenant_id = ?').all(1, 't1'),
  ),
  '/other': as(() => db.prepare("SELECT * FROM invoices WHERE tenant_id = 't2'").all()),
  '/insert': as(() => db.prepare('INSERT INTO invoices (id) VALUES (?)').run(9).changes),
  '/admin': as(() => withoutTenant(() => db.prepare('SELECT * FROM invoices').all())),
  '/users': as(() => db.prepare('SELECT * FROM users').all()),
  '/subquery': as(() => db.prepare('SELECT * FROM invoices WHERE id IN (SELECT 1)').all()),
  '/drizzle': as(() =>
    drizzle(db)
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, 1), eq(invoices.tenantId, 't1')))
      .all(),
  ),
  '/drizzle-leak': as(() => drizzle(db).select().from(invoices).where(eq(invoices.id, 1)).all()),
  '/exec': as(() => void builtin.exec('DELETE FROM invoices WHERE id = 99')),
  '/mongo': as(() => mongo.findOne({ _id: 1, tenant_id: 't1' })),
  '/mongo-and': as(() => mongo.find({ $and: [{ tenant_id: { $eq: 't1' } }] }).toArray()),
  '/mongo-id': async (_req, res) => {
    setTenant(ORG);
    await mongo.findOne({ _id: 1, tenant_id: new ObjectId(ORG) });
    res.end(JSON.stringify(await mongo.findOne({ tenant_id: { $eq: new ObjectId(ORG) } })));
  },
  '/mongo-other-id': as(() => mongo.findOne({ tenant_id: new ObjectId(ORG) })),
  '/mongo-leak': as(() => mongo.findOne({ _id: 1 })),
  '/mongo-all': as(() => mongo.find().toArray()),
  '/again': as(() => {
    const outcomes = [1, 2, 3].map(() => {
      try {
        return db.prepare('SELECT * FROM invoices').all().length;
      } catch {
        return 'refused';
      }
    });
    tries.push(outcomes);
  }),
  '/refilled': as(async () => {
    const [text, values] = ['SELECT * FROM invoices WHERE tenant_id = $1', ['t1']];
    const ask = () => pool.query(text, values).catch(() => 'refused');
    tries.push([await ask(), await ask()]);
    values[0] = 't2';
    tries.push([await ask(), await ask()]);
  }),
  '/untenanted': async (_req, res) => {
    res.end(JSON.stringify(db.prepare('SELECT * FROM invoices').all()));
  },
};

beforeAll(async () => {
  const tenant = { column: 'tenant_id', tables: ['invoices'] };
  app = await startApp({ mode: 'block', rules: { 'tenant.sink': 'block' }, tenant }, routes);
  db = new Database(':memory:');
  db.exec(SEED);
  builtin = guard(new DatabaseSync(':memory:'));
  builtin.exec(SEED);
  mongo = guard(new FakeCollection());
  pool = guard(new FakePool());
});

afterAll(async () => {
  await app.server.close();
  db.close();
  builtin.close();
});

beforeEach(() => {
  app.events.length = 0;
  tries.length = 0;
});

describe('tenant isolation at the SQL and MongoDB sinks', () => {
  it.each([
    '/leak',
    '/other',
    '/insert',
    '/drizzle-leak',
    '/exec',
    '/mongo-leak',
    '/mongo-all',
    '/mongo-other-id',
  ])('blocks %s, a query that leaves the tenant', async (path) => {
    const res = await app.get(path);
    expect([path, res.status]).toEqual([path, 403]);
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['tenant.sink']);
  });

  it.each([
    '/scoped',
    '/admin',
    '/users',
    '/drizzle',
    '/mongo',
    '/mongo-and',
    '/mongo-id',
    '/untenanted',
  ])('lets %s through with no event', async (path) => {
    const res = await app.get(path);
    expect([path, res.status]).toEqual([path, 200]);
    expect(app.events).toEqual([]);
  });

  it('refuses a query again when it is tried again, and reports it once', async () => {
    await app.get('/again');
    expect(tries).toEqual([['refused', 'refused', 'refused']]);
    expect(app.events).toHaveLength(1);
  });

  it('reads the values again when the same list holds others', async () => {
    await app.get('/refilled');
    expect(tries).toEqual([
      ['ran', 'ran'],
      ['refused', 'refused'],
    ]);
  });

  it('reports a query it cannot read, and never blocks it', async () => {
    const res = await app.get('/subquery');
    expect(res.status).toBe(200);
    const finding = app.events[0]?.findings[0];
    expect(finding?.ruleId).toBe('tenant.sink');
    expect(finding?.action).toBe('flag');
    expect(finding?.reason).toContain('unsure');
  });
});
