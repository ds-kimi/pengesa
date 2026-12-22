import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Detector, defineDetector } from '@pengesa/core';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, guardJob, isBlockedError, setTenant, setUser } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';

// One detector per kind of call, in block mode, through a real server. None
// of the values below is an attack a built-in rule knows.

const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-detect-'));
fs.writeFileSync(join(root, 'public.txt'), 'public');
fs.writeFileSync(join(root, 'salary.txt'), 'salary');
const service = http.createServer((_req, res) => res.end('ok'));
let port = 0;

class Collection {
  collectionName = 'orders';
  find(filter: unknown) {
    return { filter };
  }
  updateOne(filter: unknown, update: unknown) {
    return Promise.resolve({ filter, update });
  }
}
const orders = new Collection();
const db = new Database(':memory:');
db.exec("CREATE TABLE invoices (id INT, owner TEXT); INSERT INTO invoices VALUES (1, 'u1')");

// Prepared before the server starts, as many applications do.
let early: Database.Statement;

const detectors: Detector[] = [
  defineDetector({
    id: 'app.price',
    on: 'request',
    routes: ['POST /order'],
    why: 'the price comes from the client',
    check: ({ request }) =>
      (request.body as { price?: unknown } | undefined)?.price === undefined
        ? undefined
        : { reason: 'a price was sent', value: String((request.body as { price: unknown }).price) },
  }),
  defineDetector({
    id: 'app.trap',
    on: 'request',
    routes: ['/old-admin'],
    why: 'nobody links there',
    check: () => ({ reason: 'a path that is a trap' }),
  }),
  defineDetector({
    id: 'app.invoice-owner',
    on: 'sql',
    routes: ['GET /invoices/:id'],
    why: 'an invoice is read without its owner',
    check: ({ call, request, user, tenant }) => {
      if (!call.tables.includes('invoices')) return undefined;
      const values = call.values as unknown[];
      if (call.shape?.includes('owner = ?') && values[1] === user) return undefined;
      return { reason: `no owner for ${tenant}`, value: request.params.id };
    },
  }),
  defineDetector({
    id: 'app.orders',
    on: 'mongo',
    why: 'orders without an owner',
    check: ({ call }) =>
      call.collection === 'orders' && !(call.filter as { owner?: unknown }).owner
        ? { reason: `${call.method} without an owner` }
        : undefined,
  }),
  defineDetector({
    id: 'app.programs',
    on: 'shell',
    why: 'only echo is used',
    check: ({ call }) =>
      /^echo\b/.test(call.command)
        ? undefined
        : { reason: `another program (${call.shell ? 'shell' : call.args.length})` },
  }),
  defineDetector({
    id: 'app.files',
    on: 'file',
    why: 'salaries stay on disk',
    check: ({ call }) =>
      call.path.endsWith('salary.txt') || call.op === 'write'
        ? { reason: `a ${call.op} outside the public files` }
        : undefined,
  }),
  defineDetector({
    id: 'app.hosts',
    on: 'outbound',
    routes: ['/call'],
    why: 'one host is called',
    check: ({ call }) =>
      call.host === 'localhost' && call.port === port ? undefined : { reason: 'another host' },
  }),
  defineDetector({
    id: 'app.inside',
    on: 'outbound',
    routes: ['/call-inside'],
    why: 'billing is not called from here',
    check: ({ call }) =>
      call.host === 'billing.internal' ? { reason: 'one of our machines' } : undefined,
  }),
];

const attempt =
  (run: (value: string) => unknown): Handler =>
  async (req, res) => {
    try {
      res.end(JSON.stringify((await run(param(req.url, 'v'))) ?? 'done'));
    } catch (error) {
      if (!isBlockedError(error)) throw error;
    }
  };

let app: TestApp;
const reached: string[] = [];
beforeAll(async () => {
  await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve));
  port = (service.address() as AddressInfo).port;
  guard(db);
  guard(orders);
  app = await startApp(
    {
      mode: 'block',
      rules: Object.fromEntries(detectors.map((d) => [d.id, 'block' as const])),
    },
    {
      '/order': async (req, res) => {
        await readBody(req);
        try {
          db.prepare('SELECT 1').all();
          reached.push('query');
        } catch {}
        res.end('ordered');
      },
      '/old-admin': (_req, res) => {
        reached.push('trap');
        res.end();
      },
      '/invoices/1': attempt((v) => {
        setUser({ id: 'u1' });
        setTenant('t1');
        const all = (sql: string, ...values: unknown[]) => db.prepare(sql).all(...values);
        return v
          ? all('SELECT id FROM invoices WHERE id = ? AND owner = ?', 1, v)
          : all('SELECT id FROM invoices WHERE id = ?', 1);
      }),
      '/invoices/2': attempt((v) => {
        setUser({ id: 'u1' });
        return early.get(1, v);
      }),
      '/find': attempt((v) => orders.find(v ? { owner: v } : { paid: true })),
      '/update': attempt((v) => orders.updateOne(v ? { owner: v } : {}, { $set: { a: 1 } })),
      '/run': attempt((v) => String(execFileSync(v || 'true', ['hi']))),
      '/run-shell': attempt((v) => String(execSync(v || 'true'))),
      '/file': attempt((v) => fs.readFileSync(join(root, v || 'salary.txt'), 'utf8')),
      '/write': attempt(() => fs.promises.writeFile(join(root, 'new.txt'), 'x')),
      '/call-inside': attempt((v) => fetch(`http://${v}:${port}/`).then((r) => r.text())),
      '/call': attempt((v) =>
        fetch(`http://${v ? 'localhost' : '127.0.0.1'}:${port}/`).then((r) => r.text()),
      ),
    },
    { detectors },
  );
  early = db.prepare('SELECT id FROM invoices WHERE id = ? AND owner = ?');
});
afterAll(async () => {
  await app.server.close();
  service.close();
  fs.rmSync(root, { recursive: true });
});
beforeEach(() => {
  app.events.length = 0;
  reached.length = 0;
});

const ids = () => app.events.flatMap((event) => event.findings.map((f) => f.ruleId));
const post = (body: string, type = 'application/json') =>
  fetch(`${app.server.url}/order`, { method: 'POST', body, headers: { 'content-type': type } });

describe('a detector on a call', () => {
  it.each([
    ['/invoices/1', '/invoices/1?v=u1', 'app.invoice-owner'],
    ['/invoices/1?v=u2', '/invoices/1?v=u1', 'app.invoice-owner'],
    ['/invoices/2', '/invoices/2?v=u1', 'app.invoice-owner'],
    ['/find', '/find?v=u1', 'app.orders'],
    ['/update', '/update?v=u1', 'app.orders'],
    ['/run', '/run?v=echo', 'app.programs'],
    ['/run-shell', '/run-shell?v=echo', 'app.programs'],
    ['/file', '/file?v=public.txt', 'app.files'],
    ['/write', '/file?v=public.txt', 'app.files'],
    ['/call', '/call?v=1', 'app.hosts'],
  ])('blocks %s and lets %s through', async (bad, good, id) => {
    expect((await app.get(bad)).status).toBe(403);
    expect(ids()).toEqual([id]);
    expect((await app.get(good)).status).toBe(200);
    expect(ids()).toEqual([id]);
    expect(app.errors).toEqual([]);
  });

  it.each(['billing.internal', 'BILLING.internal', 'billing.internal.'])(
    'gives one name to a host, written %s',
    async (host) => {
      expect((await app.get(`/call-inside?v=${host}`)).status).toBe(403);
      expect(ids()).toContain('app.inside');
    },
  );

  it('names the value, the hook and the user in the event', async () => {
    await app.get('/invoices/1');
    expect(app.events[0]).toMatchObject({
      type: 'block',
      user: { id: 'u1' },
      findings: [
        {
          ruleId: 'app.invoice-owner',
          value: '1',
          reason: expect.stringMatching(/^no owner for t1 \(/),
        },
      ],
    });
  });

  it('does not see calls outside a request, nor jobs, unless it asks for them', () => {
    expect(fs.readFileSync(join(root, 'salary.txt'), 'utf8')).toBe('salary');
    expect(guardJob('pay', () => fs.readFileSync(join(root, 'salary.txt'), 'utf8'))()).toBe(
      'salary',
    );
    expect(ids()).toEqual([]);
  });
});

describe('a detector on the request', () => {
  it('blocks on the parsed body, and every dangerous call after it', async () => {
    const answer = await post('{"item":1,"price":0}');
    expect(answer.status).toBe(403);
    expect(ids()).toEqual(['app.price']);
    expect(reached).toEqual([]);
  });

  it('reads JSON sent as another type, and forms', async () => {
    expect((await post('{"price":0}', 'text/plain')).status).toBe(403);
    expect((await post('price=0', 'application/x-www-form-urlencoded')).status).toBe(403);
  });

  it('lets a normal order through', async () => {
    const answer = await post('{"item":1}');
    expect([answer.status, await answer.text()]).toEqual([200, 'ordered']);
    expect(reached).toEqual(['query']);
    expect(ids()).toEqual([]);
  });

  it('refuses a request without a body before the handler runs', async () => {
    expect((await app.get('/old-admin?x=1')).status).toBe(403);
    expect(reached).toEqual([]);
  });

  it('reports a request whose body nobody reads', async () => {
    const body = 'x'.repeat(500_000);
    await fetch(`${app.server.url}/old-admin`, { method: 'POST', body }).catch(() => undefined);
    await expect.poll(ids).toEqual(['app.trap']);
  });
});
