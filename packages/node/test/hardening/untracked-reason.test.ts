import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { guard } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { readBody } from '../support/server.ts';
import { post, type Users, users } from './support.ts';

// "More input than is tracked" sent a tester looking for the wrong limit:
// the event names the one that was met, and what raises it.

const client = guard(
  new MongoClient('mongodb://127.0.0.1:1/app', { serverSelectionTimeoutMS: 100 }),
);
let app: TestApp;
let db: Users;

beforeAll(async () => {
  db = users();
  app = await startApp(
    { mode: 'monitor', body: { maxBytes: 200_000 } },
    {
      '/find': async (req, res) => {
        await readBody(req);
        const found = client.db().collection('users').findOne({ name: 'ann' });
        await found.catch(() => {});
        res.end('ok');
      },
      '/hook': async (req, res) => {
        await readBody(req);
        db.find('ann');
        res.end('ok');
      },
    },
  );
});

afterAll(async () => {
  await app.server.close();
  await client.close();
});

/** A push event as GitHub sends it: many commits, each with the same dozen fields. */
const push = (commits: number) => ({
  ref: 'refs/heads/main',
  repository: { id: 1, full_name: 'acme/shop', owner: { login: 'acme' } },
  commits: Array.from({ length: commits }, (_, i) => ({
    id: `commit-${i}`,
    message: `It's done: select the ${i}th row -- and more`,
    author: { name: `Ann O'Neil ${i}`, email: `ann${i}@example.com` },
    added: [`src/a${i}.ts`],
    modified: [`src/b${i}.ts`, `src/c${i}.ts`],
  })),
});

const reasons = async (body: string, headers?: Record<string, string>, path = '/hook') => {
  app.events.length = 0;
  const res = await post(`${app.server.url}${path}`, body, headers);
  expect([res.status, await res.text()]).toEqual([200, 'ok']);
  return app.events.flatMap((event) => event.findings.map((f) => `${f.ruleId} ${f.reason}`));
};

it('says nothing about a webhook of an ordinary size', async () => {
  expect(await reasons(JSON.stringify(push(20)))).toEqual([]);
});

it('says nothing about a webhook with more values than are kept: all are compared', async () => {
  vi.spyOn(performance, 'now').mockReturnValue(1);
  expect(await reasons(JSON.stringify(push(300)))).toEqual([]);
  vi.restoreAllMocks();
});

it('says how many values are kept, for a call that is compared by name', async () => {
  const [reason, ...others] = await reasons(JSON.stringify(push(300)), {}, '/find');
  expect(others).toEqual([]);
  expect(reason).toMatch(/^input\.untracked .*: \d+ values in the body, where 1000 are kept/);
  expect(reason).not.toMatch(/commit-|example\.com/);
});

it('names the option for a body that is too long', async () => {
  const [reason] = await reasons(JSON.stringify({ text: 'a'.repeat(300_000) }));
  expect(reason).toContain('longer than the 200000 bytes read (option body.maxBytes)');
});

it('says so for an encoding it cannot read', async () => {
  const bytes = Buffer.from([0, 1, 2, 3, 255, 254]).toString('latin1');
  const [reason] = await reasons(bytes, { 'content-encoding': 'compress' });
  expect(reason).toContain('encoding that could not be read');
});
