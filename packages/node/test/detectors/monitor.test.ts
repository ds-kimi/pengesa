import { rmSync } from 'node:fs';
import { defineDetector } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { type FakeClient, fakeApp } from '../support/fake-pg.ts';
import { readBody } from '../support/server.ts';

// Without a rule set to `block`, detectors only report, even in block mode.

const checked: unknown[] = [];
const folder = fakeApp();
let client: FakeClient;
let app: TestApp;

beforeAll(async () => {
  app = await startApp(
    { mode: 'block' },
    {
      '/order': async (req, res) => {
        res.end(await readBody(req));
      },
      '/list': async (req, res) => {
        const values: unknown[] = [];
        for (const id of param(req.url, 'ids').split(',')) {
          values[0] = id;
          await client.query('SELECT * FROM t WHERE id = $1', values);
        }
        res.end('done');
      },
    },
    {
      root: folder.root,
      detectors: [
        defineDetector({
          id: 'app.price',
          on: 'request',
          routes: ['POST /order'],
          why: 'the price comes from the client',
          check: ({ request }) =>
            JSON.stringify(request.body).includes('price') ? { reason: 'a price' } : undefined,
        }),
        defineDetector({
          id: 'app.values',
          on: 'sql',
          why: 'only the values 1 and 2 are expected',
          check: ({ call }) => {
            const [id] = call.values as unknown[];
            checked.push(id);
            return id === '3' ? { reason: 'another value' } : undefined;
          },
        }),
      ],
    },
  );
  client = new folder.pg.Client();
});
afterAll(async () => {
  await app.server.close();
  rmSync(folder.root, { recursive: true, force: true });
});
beforeEach(() => {
  app.events.length = 0;
  checked.length = 0;
});

const reported = () =>
  app.events.flatMap((event) => event.findings.map((f) => [f.ruleId, event.type, f.action]));

it('reports a request and lets it through', async () => {
  const body = JSON.stringify({ price: 1 });
  const res = await fetch(`${app.server.url}/order`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  expect([res.status, await res.text()]).toEqual([200, body]);
  expect(reported()).toEqual([['app.price', 'flag', 'flag']]);
});

it('looks again at a query whose list of values was filled anew', async () => {
  const res = await app.get('/list?ids=1,2,3');
  expect([res.status, await res.text()]).toEqual([200, 'done']);
  expect(checked).toEqual(['1', '2', '3']);
  expect(reported()).toEqual([['app.values', 'flag', 'flag']]);
});
