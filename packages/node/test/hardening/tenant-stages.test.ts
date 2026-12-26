import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { guard, setTenant } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';

class FakeCollection {
  collectionName = 'places';
  find() {}
  aggregate(_pipeline: object[]) {
    return { toArray: () => Promise.resolve([]) };
  }
}

const near = { type: 'Point', coordinates: [2.35, 48.85] };
const vector = { index: 'v', path: 'e', queryVector: [1], numCandidates: 9, limit: 3 };
const search = { $search: { text: { query: 'cafe', path: 'name' } } };
const mine = { $match: { tenant_id: 't1' } };

let app: TestApp;
let pipeline: object[] = [];

beforeAll(async () => {
  const places = guard(new FakeCollection());
  app = await startApp(
    { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant: { column: 'tenant_id' } },
    {
      '/': async (_req, res) => {
        setTenant('t1');
        res.end(JSON.stringify(await places.aggregate(pipeline).toArray()));
      },
    },
  );
});

afterAll(() => app.server.close());
beforeEach(() => {
  app.events.length = 0;
});

// MongoDB takes these three stages only as the first of a pipeline: no `$match` can stand before.
it.each([
  ['$geoNear', [{ $geoNear: { near, distanceField: 'd', query: { tenant_id: 't1' } } }]],
  ['$geoNear and $match', [{ $geoNear: { near, distanceField: 'd' } }, mine]],
  ['$vectorSearch', [{ $vectorSearch: { ...vector, filter: { tenant_id: { $eq: 't1' } } } }]],
  ['$vectorSearch and $match', [{ $vectorSearch: vector }, mine]],
  ['$search and $match', [search, mine]],
])('lets a pipeline that keeps to the tenant through: %s', async (_name, stages) => {
  pipeline = stages;
  expect((await app.get('/')).status).toBe(200);
  expect(app.events).toEqual([]);
});

it.each([
  ['$geoNear alone', [{ $geoNear: { near, distanceField: 'd' } }]],
  ['another tenant', [{ $geoNear: { near, distanceField: 'd', query: { tenant_id: 't2' } } }]],
  ['a $match with another', [search, { $match: { tenant_id: 't2' } }]],
  ['a $match with none', [search, { $match: { open: true } }]],
  ['the counts of a search', [search, mine, { $limit: 1 }, { $set: { n: '$$SEARCH_META.count' } }]],
  ['a $match that comes late', [search, { $group: { _id: '$tenant_id' } }, mine]],
  ['a $match after rows were mixed', [{ $group: { _id: '$tenant_id' } }, mine]],
])('refuses one that does not: %s', async (_name, stages) => {
  pipeline = stages;
  expect((await app.get('/')).status).toBe(403);
});
