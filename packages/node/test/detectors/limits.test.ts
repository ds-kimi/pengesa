import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  neverFromClient,
  onlyFiles,
  onlyHosts,
  onlyQueries,
  ownedBy,
  sequence,
  trap,
} from '@pengesa/core';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, guardJob, isBlockedError, setUser } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';

// The cases docs/limits.md says no built-in rule finds, each on two routes
// that run the same code: `/open/...` has every rule in block mode, and
// `/held/...` has a detector as well.

const STORED = "x' OR '1'='1";
const folder = fs.mkdtempSync(join(tmpdir(), 'pengesa-limits-'));
fs.writeFileSync(join(folder, 'terms.txt'), 'terms');
fs.writeFileSync(join(folder, 'payroll.txt'), 'payroll');
const db = guard(new Database(':memory:'));
db.exec(`
  CREATE TABLE users (id INTEGER, name TEXT, password TEXT);
  INSERT INTO users VALUES (1, 'ann', 'z'), (2, 'bob', 'a');
  CREATE TABLE stored (name TEXT);
  CREATE TABLE events (actor TEXT);
  INSERT INTO events VALUES ('ann'), ('bob');
  CREATE TABLE invoices (id INTEGER, owner TEXT);
  INSERT INTO invoices VALUES (1, 'ann'), (2, 'bob');
`);
const all = (sql: string, ...values: unknown[]) => db.prepare(sql).all(...values) as unknown[];
const stored = () => (all('SELECT name FROM stored')[0] as { name: string }).name;
const digest = () => all(`SELECT * FROM events WHERE actor = '${stored()}'`);
const heldDigest = guardJob('digest', digest);
const openDigest = guardJob('open-digest', digest);
const service = http.createServer((_req, res) => res.end('inside'));
let port = 0;

const connect = (host: string) =>
  new Promise<string>((resolve, reject) => {
    http
      .get({ host, port, agent: false }, (res) => {
        res.resume().on('end', () => resolve('inside'));
      })
      .on('error', reject);
  });

const code: Record<string, (req: http.IncomingMessage) => unknown> = {
  profile: () => digest(),
  // Three parameters, one condition.
  split: ({ url }) =>
    all(`SELECT id FROM users WHERE id = ${['a', 'b', 'c'].map((n) => param(url, n)).join(' ')}`),
  sort: ({ url }) => all(`SELECT id FROM users ORDER BY ${param(url, 'by')}`),
  one: ({ url }) => all(`SELECT id FROM users WHERE id = ${param(url, 'id')}`),
  fetch: ({ url }) => connect(param(url, 'a') + param(url, 'b')),
  file: ({ url }) => fs.readFileSync(join(folder, `${param(url, 'name')}.txt`), 'utf8'),
  invoice: ({ url }) => {
    setUser({ id: 'ann' });
    return all('SELECT * FROM invoices WHERE id = ?', Number(param(url, 'id')));
  },
  order: async (req) => JSON.parse((await readBody(req)) || '{}'),
  coupon: ({ url }) => param(url, 'code'),
};
const routes: Record<string, Handler> = {};
for (const [name, run] of Object.entries(code)) {
  const handler: Handler = async (req, res) => {
    try {
      res.end(JSON.stringify(await run(req)));
    } catch (error) {
      if (!isBlockedError(error)) throw error;
      res.end('refused');
    }
  };
  routes[`/open/${name}`] = handler;
  routes[`/held/${name}`] = handler;
}

let app: TestApp;
beforeAll(async () => {
  await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve));
  port = (service.address() as AddressInfo).port;
  const detectors = [
    onlyQueries({
      id: 'app.queries',
      routes: ['/held/profile', '/held/split', '/held/sort', '/held/one', 'JOB /digest'],
      jobs: true,
      shapes: [
        'SELECT name FROM stored',
        'SELECT * FROM events WHERE actor = ?',
        'SELECT id FROM users WHERE id = ?',
        'SELECT id FROM users ORDER BY name',
      ],
    }),
    onlyHosts({ id: 'app.hosts', routes: ['/held/fetch'], hosts: ['127.0.0.1'] }),
    onlyFiles({ id: 'app.files', routes: ['/held/file'], read: [join(folder, 'terms.txt')] }),
    ownedBy({ id: 'app.owner', routes: ['/held/invoice'], table: 'invoices', column: 'owner' }),
    neverFromClient({ id: 'app.price', routes: ['POST /held/order'], fields: ['price'] }),
    sequence({
      id: 'app.codes',
      routes: ['/held/coupon'],
      key: 'query.code',
      limit: 3,
      window: '1h',
    }),
    trap({ id: 'app.trap', paths: ['/held/v0/**'] }),
  ];
  const rules = Object.fromEntries(detectors.map(({ id }) => [id, 'block' as const]));
  const builtin = { 'sqli.sink': 'block', 'path.sink': 'block', 'ssrf.sink': 'block' } as const;
  app = await startApp({ mode: 'block', rules: { ...builtin, ...rules } }, routes, { detectors });
});
afterAll(async () => {
  await app.server.close();
  service.close();
  fs.rmSync(folder, { recursive: true });
});
beforeEach(() => {
  db.exec('DELETE FROM stored');
  db.prepare('INSERT INTO stored VALUES (?)').run(STORED);
  app.events.length = 0;
});

const ids = () => app.events.flatMap((event) => event.findings.map((f) => f.ruleId));
/** What the route answered, or how it was refused. */
async function ask(path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${app.server.url}${path}`, init);
  const text = await res.text();
  return res.status === 403 ? 'refused' : text === 'refused' ? text : JSON.parse(text);
}

const post = (json: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(json),
});

describe('a limit of the built-in rules', () => {
  it.each([
    ['prod-x-108, a stored value in a later request', 'profile', 'app.queries', 2],
    ['sqli-x-011, a condition sent in three parts', 'split?a=0&b=OR&c=1', 'app.queries', 2],
    ['one token, another column to sort by', 'sort?by=password', 'app.queries', 2],
    ['one token, a column where a number goes', 'one?id=id', 'app.queries', 2],
    ['ssrf-x-019, a host in two parts', 'fetch?a=local&b=host', 'app.hosts', 'inside'],
    ['another file of an allowed folder', 'file?name=payroll', 'app.files', 'payroll'],
    ['the invoice of somebody else', 'invoice?id=2', 'app.owner', 1],
  ])('%s: open without a detector, closed with one', async (_, path, id, answer) => {
    const open = await ask(`/open/${path}`);
    expect(Array.isArray(open) ? open.length : open).toBe(answer);
    expect(app.events).toEqual([]);
    expect(await ask(`/held/${path}`)).toBe('refused');
    expect(ids()).toEqual([id]);
  });

  it('prod-x-104, a stored value in a job: the same', () => {
    expect(openDigest()).toHaveLength(2);
    expect(app.events).toEqual([]);
    expect(() => heldDigest()).toThrow(expect.objectContaining({ code: 'PENGESA_BLOCKED' }));
    expect(ids()).toEqual(['app.queries']);
    expect(app.events[0]?.request).toEqual({ method: 'JOB', path: '/digest' });
  });

  it('a price chosen by the client: the same', async () => {
    const order = { item: 1, price: 0 };
    expect(await ask('/open/order', post(order))).toEqual(order);
    expect(app.events).toEqual([]);
    expect(await ask('/held/order', post(order))).toBe('refused');
    expect(ids()).toEqual(['app.price']);
  });

  it('codes tried in turn: the same', async () => {
    const walk = async (at: string) => {
      const answers: unknown[] = [];
      for (const n of [1, 2, 3, 4]) answers.push(await ask(`/${at}/coupon?code=C${n}`));
      return answers;
    };
    expect(await walk('open')).toEqual(['C1', 'C2', 'C3', 'C4']);
    expect(app.events).toEqual([]);
    expect(await walk('held')).toEqual(['C1', 'C2', 'C3', 'refused']);
    expect(ids()).toEqual(['app.codes']);
  });

  it('a trap is reported, and answers the 404 of the application in block mode', async () => {
    const known = await fetch(`${app.server.url}/held/nothing`);
    const trapped = await fetch(`${app.server.url}/held/v0/users`);
    expect(trapped.status).toBe(404);
    expect(await trapped.text()).toBe(await known.text());
    expect(ids()).toEqual(['app.trap']);
  });
});

describe('the same detectors on normal use', () => {
  it.each([
    ['split?a=1&b=&c=', 1],
    ['sort?by=name', 2],
    ['one?id=2', 1],
    ['fetch?a=127.0&b=.0.1', 'inside'],
    ['file?name=terms', 'terms'],
  ])('pass %s', async (path, answer) => {
    const got = await ask(`/held/${path}`);
    expect(Array.isArray(got) ? got.length : got).toBe(answer);
    expect(app.events).toEqual([]);
  });

  it('pass a stored name that is only a name, and an order', async () => {
    db.prepare('UPDATE stored SET name = ?').run('ann');
    expect(await ask('/held/profile')).toHaveLength(1);
    expect(heldDigest()).toHaveLength(1);
    expect(await ask('/held/order', post({ item: 1 }))).toEqual({ item: 1 });
    expect(app.events).toEqual([]);
  });
});
