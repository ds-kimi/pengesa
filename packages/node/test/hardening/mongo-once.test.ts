import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { guard } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';

// `findOne` of the driver calls `find`, `countDocuments` calls `aggregate`
// and `bulkWrite` calls `raw`: one call of the application is one event.
const client = guard(
  new MongoClient('mongodb://127.0.0.1:1/app', { serverSelectionTimeoutMS: 100 }),
);
const users = client.db().collection('users');
const filter = { name: { $ne: 'zz' } };
const CALLS: Record<string, () => Promise<unknown>> = {
  '/findOne': () => users.findOne(filter),
  '/countDocuments': () => users.countDocuments(filter),
  '/bulkWrite': () => users.bulkWrite([{ deleteOne: { filter } }, { deleteMany: { filter } }]),
};
const replacing = () => users.bulkWrite([{ replaceOne: { filter, replacement: {} } }]);
const documents = [{ rule: { name: { $ne: 'zz' } } }];
const one = documents[0] as object;
/** They store what the client sent: a `$` in a document is no operator. */
const STORES: Record<string, () => Promise<unknown>> = {
  '/insertMany': () => users.insertMany(documents),
  '/insertOne': () => users.bulkWrite([{ insertOne: { document: one } }]),
  '/replaceOne': () => users.bulkWrite([{ replaceOne: { filter: {}, replacement: one } }]),
  '/raw': () => {
    const bulk = users.initializeOrderedBulkOp();
    return bulk.raw({ insertOne: one } as never).execute();
  },
  '/client': () => client.bulkWrite([{ namespace: 'app.users', name: 'insertOne', document: one }]),
};
let app: TestApp;

beforeAll(async () => {
  const routes = Object.entries({ ...CALLS, ...STORES, '/filter': replacing }).map(
    ([path, run]) => [
      path,
      async (_: unknown, res: { end(text: string): void }) => {
        await run().catch(() => {});
        res.end('ok');
      },
    ],
  );
  app = await startApp({ mode: 'monitor' }, Object.fromEntries(routes));
});

afterAll(async () => {
  await app.server.close();
  await client.close();
});

it.each(Object.keys(CALLS))('reports %s once', async (path) => {
  app.events.length = 0;
  await app.get(`${path}?name[$ne]=zz`);
  expect(app.events.map((e) => e.findings[0]?.reason)).toEqual([
    expect.stringContaining(`NoSQL injection in ${path.slice(1)}:`),
  ]);
});

it.each(Object.keys(STORES))('reports nothing for the documents of %s', async (path) => {
  app.events.length = 0;
  await app.get(`${path}?name[$ne]=zz`);
  expect(app.events).toEqual([]);
});

it('still reports the filter of a replacement in a bulk', async () => {
  app.events.length = 0;
  await app.get('/filter?name[$ne]=zz');
  expect(app.events).toHaveLength(1);
});
