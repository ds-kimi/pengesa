import type { SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, hookReport } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import { ATTACK } from './support/probe.ts';
import { type Handler, readBody } from './support/server.ts';

// The real clients are in `e2e/prisma/`. Here is the shape they share, for
// what does not need one: other databases, unknown versions, one report.

interface Call {
  action: string;
  clientMethod: string;
  args: unknown;
}

class Prisma {
  calls: Call[] = [];
  constructor(
    readonly _activeProvider: string,
    readonly send: (call: Call) => unknown = () => [],
  ) {}
  readonly _runtimeDataModel = {
    models: {
      User: {
        fields: [
          { name: 'name', type: 'String' },
          { name: 'home', type: 'Address' },
        ],
      },
    },
    types: { Address: { fields: [{ name: 'street', type: 'String' }] } },
  };
  $transaction() {}
  async _request(call: Call) {
    this.calls.push(call);
    // Prisma waits for its engine before the driver is called.
    await new Promise((resolve) => setImmediate(resolve));
    return this.send(call);
  }
  $queryRawUnsafe(...args: unknown[]) {
    return this._request({ action: 'queryRaw', clientMethod: '$queryRawUnsafe', args });
  }
  findMany(where: unknown) {
    const call = { model: 'User', action: 'findMany', clientMethod: 'user.findMany' };
    return this._request({ ...call, args: { where } });
  }
  $runCommandRaw(args: unknown) {
    return this._request({ action: 'runCommandRaw', clientMethod: '$runCommandRaw', args });
  }
}

const sqlite = new Database(':memory:');
sqlite.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ada')");
const viaDriver = ({ args }: Call) => {
  const [sql, ...values] = args as [string, ...unknown[]];
  sqlite.prepare('SELECT 1').all();
  return sqlite
    .prepare(sql)
    .bind(...values)
    .all();
};

const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
let app: TestApp;
let adapted: Prisma;
let mongo: Prisma;

const routes: Record<string, Handler> = {
  '/adapted': async (req, res) => {
    const sql = unsafe(param(req.url, 'v'));
    res.end(JSON.stringify(await Promise.all([1, 2].map(() => adapted.$queryRawUnsafe(sql)))));
  },
  '/mongo': async (req, res) => {
    const filter = JSON.parse(await readBody(req));
    res.end(JSON.stringify(await mongo.$runCommandRaw({ find: 'users', filter })));
  },
  '/street': async (req, res) => {
    const { street } = JSON.parse(await readBody(req));
    res.end(JSON.stringify(await mongo.findMany({ home: { is: { street } } })));
  },
  '/search': async (req, res) => {
    const { filter } = JSON.parse(await readBody(req));
    res.end(JSON.stringify(await mongo.findMany(filter)));
  },
};

const post = (path: string, body: unknown) =>
  fetch(`${app.server.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const reasons = (events: readonly SecurityEvent[]) =>
  events.flatMap(({ findings }) => findings.map(({ ruleId, reason }) => `${ruleId} ${reason}`));

beforeAll(async () => {
  app = await startApp({ rules: { 'nosqli.sink': 'block' } }, routes);
  adapted = guard(new Prisma('sqlite', viaDriver));
  mongo = guard(new Prisma('mongodb'));
});
beforeEach(() => {
  app.events.length = 0;
  app.errors.length = 0;
});
afterAll(() => app.server.close());

describe('guard() on a Prisma client', () => {
  it('reports a query once, though the driver of the adapter sees it too', async () => {
    const res = await app.get(`/adapted?v=${encodeURIComponent(ATTACK)}`);
    expect(await res.json()).toHaveLength(2);
    expect(reasons(app.events)).toEqual([expect.stringMatching(/^sqli\.sink .*guard:prisma/)]);
  });

  it('checks the raw commands of MongoDB for operators', async () => {
    expect((await post('/mongo', { name: 'ada' })).status).toBe(200);
    expect((await post('/mongo', { name: { $ne: '' } })).status).toBe(403);
    expect(reasons(app.events)).toEqual([expect.stringMatching(/^nosqli\.sink .*\$ne/)]);
    expect(mongo.calls).toHaveLength(1);
  });

  it('reports a filter that clients may write, and never blocks it', async () => {
    expect((await post('/search', { filter: { name: { contains: 'a' } } })).status).toBe(200);
    expect(reasons(app.events)).toEqual([
      expect.stringMatching(/^nosqli\.sink .*contains on name.*allow this path/),
    ]);
    expect(app.events[0]?.findings[0]).toMatchObject({ action: 'flag', wouldBlock: false });
  });

  it('reads the filters on a composite type of MongoDB, and those of a padded body', async () => {
    const pad = Object.fromEntries(Array.from({ length: 1_200 }, (_, i) => [`p${i}`, 'x']));
    const home = { is: { street: { not: '' } } };
    expect((await post('/street', { street: { not: '' } })).status).toBe(403);
    expect(reasons(app.events)).toEqual([expect.stringMatching(/^nosqli\.sink .*not on street/)]);
    app.events.length = 0;
    // By name, only the values kept are compared: the event says so.
    expect((await post('/search', { ...pad, filter: { home } })).status).toBe(200);
    expect(reasons(app.events)).toEqual([expect.stringMatching(/^input\.untracked /)]);
  });

  it('wraps a client once, and the one that `$extends` builds on', () => {
    const base = new Prisma('postgresql');
    const extended = Object.assign(Object.create(base), { _originalClient: base });
    expect(guard(extended)).toBe(extended);
    const wrapped = base._request;
    expect(wrapped).not.toBe(Prisma.prototype._request);
    guard(base);
    expect(base._request).toBe(wrapped);
    expect(Object.keys(base)).not.toContain('_request');
  });

  it.each([
    ['the SQL of a database with no dialect here', new Prisma('sqlserver'), /raw .* on sqlserver/],
    ['a version without `_request`', { $transaction() {}, _activeProvider: 'mysql' }, /not known/],
  ])('says that %s is not checked', (_, client, message) => {
    const named = () => hookReport().hooks.map(({ name }) => name);
    const before = named();
    expect(guard(client)).toBe(client);
    expect(String(app.errors[0])).toMatch(message);
    expect(named()).toEqual(before);
  });
});
