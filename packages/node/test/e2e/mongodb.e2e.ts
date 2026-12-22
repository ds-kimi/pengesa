import { type Collection, MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMongo } from '../../../../tests/support/mongo.ts';
import { dockerAvailable } from '../../../../tests/support/postgres.ts';
import { guard, guardJob, hookReport, untrusted } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';

let app: TestApp;
let stop = () => {};
let client: MongoClient;
let users: Collection;

type Body = Record<string, unknown>;

const json =
  (run: (body: Body) => Promise<unknown>): Handler =>
  async (req, res) => {
    res.end(JSON.stringify(await run(JSON.parse(await readBody(req)) as Body)));
  };

// A login that trusts the shape of the body: the classic operator injection.
const routes: Record<string, Handler> = {
  '/login': json(async (b) => users.findOne({ name: b.name, password: b.password })),
  '/find': json(async (b) => users.find({ name: b.name }).toArray()),
  '/count': json(async (b) => users.countDocuments({ password: b.password })),
  '/update': json(async (b) => users.updateOne({ name: b.name }, { $set: { seen: true } })),
  '/delete': json(async (b) => users.deleteMany({ name: b.name })),
  '/aggregate': json(async (b) => users.aggregate([{ $match: { name: b.name } }]).toArray()),
  '/where': json(async (b) => users.find({ $where: `this.name == '${b.name}'` }).toArray()),
  '/adults': json(async (b) => users.find({ age: { $gt: 18 }, name: b.name }).toArray()),
  '/as-text': json(async (b) => users.findOne({ name: String(b.name) })),
};

const post = (path: string, body: Body) =>
  fetch(`${app.server.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe.skipIf(!dockerAvailable())('mongodb against a real MongoDB', () => {
  beforeAll(async () => {
    const db = await startMongo();
    stop = db.stop;
    app = await startApp({ mode: 'block', rules: { 'nosqli.sink': 'block' } }, routes);
    client = guard(await new MongoClient(db.url).connect());
    users = client.db().collection('users');
    await users.insertMany([
      { name: 'ada', password: 'pw1', age: 36 },
      { name: "O'Brien", password: 'pw2', age: 17 },
    ]);
  });

  afterAll(async () => {
    await app?.server.close();
    await client?.close();
    stop();
  });

  const NE = { $ne: null };
  const ATTACKS: Array<[string, Body]> = [
    ['/login', { name: 'ada', password: NE }],
    ['/find', { name: { $regex: '.*' } }],
    ['/count', { password: { $gt: '' } }],
    ['/update', { name: NE }],
    ['/delete', { name: { $nin: [] } }],
    ['/aggregate', { name: NE }],
    ['/where', { name: "x' || '1'=='1" }],
    ['/count', { password: { $_internalExprGte: '' } }],
    ['/count', { password: { $not: { $bitsAllClear: 0 } } }],
  ];

  it.each(ATTACKS)('blocks an operator from the request in %s', async (path, body) => {
    app.events.length = 0;
    expect((await post(path, body)).status).toBe(403);
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['nosqli.sink']);
  });

  it('blocked every one of them before it ran', async () => {
    expect(await users.countDocuments({})).toBe(2);
    expect(await users.countDocuments({ seen: true })).toBe(0);
  });

  it('really was an injection: outside a request the login succeeds', async () => {
    expect(await users.findOne({ name: 'ada', password: NE })).toMatchObject({ name: 'ada' });
    expect(await users.countDocuments({ password: { $_internalExprGte: '' } })).toBe(2);
    expect(await users.countDocuments({ age: { $bitsAllClear: 0 } })).toBe(2);
  });

  it('lets ordinary values through, operators written by the developer included', async () => {
    app.events.length = 0;
    const login = await post('/login', { name: 'ada', password: 'pw1' });
    expect(await login.json()).toMatchObject({ name: 'ada' });
    expect(await (await post('/adults', { name: 'ada' })).json()).toHaveLength(1);
    expect(await (await post('/find', { name: "O'Brien" })).json()).toHaveLength(1);
    for (const name of ['$ne', '{"$ne":null}', 'a.$gt', "it's; DROP users --"]) {
      expect((await post('/find', { name })).status).toBe(200);
    }
    expect(app.events).toEqual([]);
  });

  it('lets the attack through once the application made the value a string', async () => {
    app.events.length = 0;
    const res = await post('/as-text', { name: NE });
    expect([res.status, await res.text()]).toEqual([200, 'null']);
    expect(app.events).toEqual([]);
  });

  // Round 6: a profile stored from a JSON body keeps its operator, and a job
  // later uses the stored field as a filter.
  it('second order: a job blocks a stored operator once it marks the document', async () => {
    const profiles = client.db().collection('profiles');
    await profiles.insertOne({ owner: 'eve', name: { $ne: null } });
    const job = (mark: boolean) =>
      guardJob('digest', async () => {
        const found = await profiles.findOne({ owner: 'eve' }, { projection: { _id: 0 } });
        const profile = (mark ? untrusted(found) : found) as unknown as { name: unknown };
        return users.findOne({ name: profile.name });
      })();
    expect(await job(false)).toMatchObject({ name: 'ada' });
    await expect(job(true)).rejects.toMatchObject({ code: 'PENGESA_BLOCKED' });
  });

  it('reports both hooks as active, with no internal error', () => {
    const byName = Object.fromEntries(hookReport().hooks.map((h) => [h.name, h.status]));
    expect(byName.mongodb).toBe('active');
    expect(byName['guard:mongodb']).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
