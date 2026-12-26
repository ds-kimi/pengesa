import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { isBlockedError, setUser } from '../src/index.ts';
import { users } from './hardening/support.ts';
import { param, startApp, type TestApp } from './support/app.ts';

// A handler that catches what `setUser` threw goes on: no call that a hook
// sees is made for the user, whether or not a value of the request is in it.

const reached: string[] = [];
const service = http.createServer((_req, res) => res.end('ok'));
const db = users();
let port: number;
let app: TestApp;

const calls: Record<string, () => unknown> = {
  query: () => db.find('ann'),
  file: () => fs.readFileSync('package.json'),
  'file by promise': () => fs.promises.readFile('package.json'),
  'connection by name': () => fetch(`http://localhost:${port}/`),
  'connection by address': () => fetch(`http://127.0.0.1:${port}/`),
};

beforeAll(async () => {
  await new Promise<void>((resolve) => service.listen(0, resolve));
  port = (service.address() as AddressInfo).port;
  app = await startApp(
    { mode: 'block', deny: { users: ['banned'] } },
    {
      '/': async (req, res) => {
        await Promise.resolve()
          .then(() => setUser({ id: param(req.url, 'u') }))
          .catch(() => {});
        for (const [name, call] of Object.entries(calls)) {
          await Promise.resolve()
            .then(call)
            .then(() => reached.push(name))
            .catch((error) => isBlockedError(error) || reached.push(`${name}: ${error}`));
        }
        res.end('done');
      },
      '/before': async (_req, res) => {
        const ask = async () => (await fetch(`http://127.0.0.1:${port}/`)).text();
        reached.push(await ask());
        await Promise.resolve()
          .then(() => setUser({ id: 'banned' }))
          .catch(() => {});
        await ask().then(
          () => reached.push('again'),
          () => {},
        );
        res.end('done');
      },
    },
  );
});
afterAll(async () => {
  await app.server.close();
  service.closeAllConnections();
  service.close();
});
beforeEach(() => {
  app.events.length = 0;
  reached.length = 0;
});

it('makes no call for a denied user, and reports it once', async () => {
  expect((await app.get('/?u=banned')).status).toBe(403);
  expect(reached).toEqual([]);
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['user.deny']);
});

it('makes them all for another', async () => {
  expect((await app.get('/?u=ann')).status).toBe(200);
  expect(reached).toEqual(Object.keys(calls));
  expect(app.events).toEqual([]);
});

it('refuses a connection that was made before the user was named', async () => {
  expect((await app.get('/before')).status).toBe(403);
  expect(reached).toEqual(['ok']);
});
