import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, type Users, users } from './support.ts';

// An API key looked up in a table is the first query of many applications,
// and `Authorization` is where the key arrives.

const base64 = (value: unknown) =>
  Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const decoded = (part = '') => Buffer.from(part, 'base64').toString();

let app: TestApp;
let db: Users;
let keys: http.Server;
beforeAll(async () => {
  db = users();
  keys = http.createServer((_req, res) => void res.end('{}')).listen(0, '127.0.0.1');
  await new Promise((resolve) => keys.once('listening', resolve));
  const token = (auth = '') => auth.slice(auth.indexOf(' ') + 1);
  app = await startApp(BLOCK, {
    '/key': (req, res) => void res.end(String(db.find(token(req.headers.authorization)).length)),
    '/basic': (req, res) => {
      const [name = ''] = decoded(token(req.headers.authorization)).split(':');
      res.end(String(db.find(name).length));
    },
    '/kid': (req, res) => {
      const { kid } = JSON.parse(decoded(token(req.headers.authorization).split('.')[0]));
      res.end(String(db.find(kid).length));
    },
    '/issuer': async (req, res) => {
      const { iss } = JSON.parse(decoded(token(req.headers.authorization).split('.')[1]));
      res.end(await (await fetch(`${iss}/keys`)).text());
    },
  });
});
afterAll(async () => {
  keys.close();
  await app.server.close();
});
beforeEach(() => {
  db.ran.length = 0;
  app.events.length = 0;
});

const get = (path: string, authorization: string) =>
  fetch(`${app.server.url}${path}`, { headers: { authorization } });
const jwt = (head: object, claims: object) => `Bearer ${base64(head)}.${base64(claims)}.c2ln`;

describe('what an application takes out of Authorization', () => {
  it.each([
    ['/key', `Bearer ${ATTACK}`],
    ['/basic', `Basic ${Buffer.from(`${ATTACK}:pw`).toString('base64')}`],
    ['/kid', jwt({ alg: 'HS256', kid: ATTACK }, { sub: 'ann' })],
  ])('is checked in a query: %s', async (path, authorization) => {
    expect((await get(path, authorization)).status).toBe(403);
    expect(db.ran).toEqual([]);
    const written = JSON.stringify(app.events);
    expect(written).toContain('sqli.sink');
    expect(written).not.toContain("'1'='1");
  });

  it('passes when it is a key, a name or a token', async () => {
    expect(await (await get('/key', 'Bearer ann')).text()).toBe('1');
    expect(await (await get('/basic', `Basic ${base64('ann:p:w')}`)).text()).toBe('1');
    expect(await (await get('/kid', jwt({ kid: 'ann' }, {}))).text()).toBe('1');
    expect(app.events).toEqual([]);
  });

  it('does not make the issuer of a token a target of the client', async () => {
    const iss = `http://127.0.0.1:${(keys.address() as AddressInfo).port}`;
    expect(await (await get('/issuer', jwt({}, { iss }))).text()).toBe('{}');
    expect(app.events).toEqual([]);
  });
});
