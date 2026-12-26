import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { BLOCK, settle } from './support.ts';

// An agent with `maxSockets` keeps a request until another is done. When the
// server closes that connection, the next opens from the end of the other one: in the context of whoever
// made it, or in none.

const seen: string[] = [];
const internal = http.createServer((req, res) => {
  seen.push(req.url ?? '');
  // So that the next one needs a connection of its own.
  res.setHeader('connection', 'close');
  // The first is answered once another waits for its connection.
  const answer = () => {
    if (seen.length === 1 && isHeld && !Object.keys(agent.requests).length) setTimeout(answer, 5);
    else res.end('INTERNAL');
  };
  answer();
});
let agent: http.Agent;
let isHeld = true;
let port: number;
/** The connection for `/ask` is being opened: its name is looked up. */
let dialled: Promise<void>;
let nowDialled = () => {};
let app: TestApp;

const reached = async (count: number) => {
  while (seen.length < count) await settle(5);
};
const ask = (host: string, path: string) =>
  new Promise<string>((resolve) => {
    http
      .get({ host, port, path, agent }, (res) => {
        res.resume();
        res.on('end', () => resolve('answered'));
      })
      .on('error', (error) => resolve(error.message));
  });

beforeAll(async () => {
  await new Promise<void>((resolve) => internal.listen(0, '127.0.0.1', resolve));
  port = (internal.address() as AddressInfo).port;
  app = await startApp(BLOCK, {
    '/own': async (_req, res) => void res.end(await ask('localhost', '/own')),
    '/late': async (_req, res) => {
      await dialled;
      res.end(await ask('localhost', '/own'));
    },
    '/ask': async (req, res) => {
      const asked = ask(param(req.url, 'host'), '/asked');
      nowDialled();
      const answer = await asked;
      if (!res.writableEnded) res.end(answer);
    },
  });
});
afterAll(async () => {
  await app.server.close();
  internal.closeAllConnections();
  internal.close();
});
beforeEach(() => {
  agent = new http.Agent({ maxSockets: 1 });
  dialled = new Promise((resolve) => {
    nowDialled = resolve;
  });
  isHeld = true;
  seen.length = 0;
  app.events.length = 0;
});

it.each([
  ['of no request', () => ask('localhost', '/own')],
  ['of another request', async () => (await app.get('/own')).text()],
])('checks a request that waited in its agent for one %s', async (_name, first) => {
  const before = first();
  await reached(1);
  const answer = await app.get('/ask?host=localhost');
  await before;
  expect(answer.status).toBe(403);
  expect(seen).toEqual(['/own']);
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['ssrf.sink']);
});

it('lets through one that waited for a host the application chose', async () => {
  const before = ask('localhost', '/own');
  await reached(1);
  expect(await (await app.get('/own')).text()).toBe('answered');
  await before;
  expect(seen).toEqual(['/own', '/own']);
  expect(app.events).toEqual([]);
});

it.each([
  ['of another client', async () => (await app.get('/late')).text()],
  ['of no request', () => dialled.then(() => ask('localhost', '/own'))],
])('a refused one does not take along one %s that waits for its connection', async (_name, own) => {
  isHeld = false;
  const behind = own();
  expect((await app.get('/ask?host=localhost')).status).toBe(403);
  expect(await behind).toBe('answered');
  expect(seen).toEqual(['/own']);
  expect(app.events).toHaveLength(1);
});
