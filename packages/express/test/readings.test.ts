import type { Server } from 'node:http';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, pengesa, pengesaErrors } from '../src/index.ts';
import { ATTACK, recorder, versions } from './support/app.ts';

// What Express and body-parser hand a route when the client picks a charset
// or a header that they read another way than the rest of the world.

const record = recorder();
const middleware = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block' } },
  { log: false, sinks: record.sinks, onError: record.onError },
);

/** The names the route was given, and the queries that ran with them. */
const given: string[] = [];
const ran: string[] = [];
const db = guard(new Database(':memory:'));
db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann')");
function find(name: string): unknown[] {
  given.push(name);
  const rows = db.prepare(`SELECT name FROM users WHERE name = '${name}'`).all();
  ran.push(name);
  return rows;
}

function routes(make: (typeof versions)[string]): Express {
  const app = make();
  app.set('trust proxy', true);
  app.use(middleware);
  app.post('/json', make.json(), (req, res) => void res.json(find(req.body.name)));
  app.post('/any', make.json({ type: () => true }), (req, res) => {
    res.json(find(req.body.name));
  });
  app.get('/ip', (req, res) => void res.json(find(String(req.ip))));
  app.get('/host', (req, res) => void res.json(find(String(req.hostname))));
  app.get(['/export/:id.json', '/between/:from-:to'], (req, res) => {
    res.json(find(String(req.params.id ?? req.params.to)));
  });
  app.get('/of', (req, res) => void res.json(find(String(req.subdomains[0]))));
  app.use(pengesaErrors());
  return app;
}

const little = Buffer.from(JSON.stringify({ name: ATTACK }), 'utf16le');
const big = Buffer.from(little).swap16();
const utf7 = Buffer.from(JSON.stringify({ name: ATTACK }).replace(/'/g, '+ACc-'));
const imap = Buffer.from(JSON.stringify({ name: ATTACK }).replace(/'/g, '&ACc-'));

describe.each(Object.entries(versions))('readings: %s', (name, make) => {
  let server: Server;
  beforeAll(async () => {
    server = await new Promise((resolve) => {
      const listening = routes(make).listen(0, '127.0.0.1', () => resolve(listening));
    });
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));
  beforeEach(() => {
    given.length = 0;
    ran.length = 0;
  });

  /** Status of a request sent with the headers as they are: `fetch` refuses some. */
  const send = (path: string, headers: Record<string, string>, body?: Buffer) =>
    new Promise<number | undefined>((resolve, reject) => {
      const { port } = server.address() as AddressInfo;
      const method = body ? 'POST' : 'GET';
      const req = http.request({ port, host: '127.0.0.1', path, method, headers }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.end(body);
    });

  it.each<[string, string, Buffer]>([
    ['/json', 'application/json; charset=utf-16', big],
    ['/json', 'application/json; charset=utf-16-be', big],
    ['/json', 'application/json; charset=utf-7-imap', imap],
    ['/json', 'application/json; charset="utf\\-7"', utf7],
    ['/any', 'application/octet-stream; charset=utf-16', big],
    ['/any', 'application/octet-stream; charset=utf-16le', little],
    ['/any', 'image/png; charset=utf-7', utf7],
  ])('%s %s', async (path, type, body) => {
    expect(await send(path, { 'content-type': type }, body)).toBe(403);
    expect([given, ran]).toEqual([[ATTACK], []]);
  });

  // body-parser 1 refuses the encoding, and Node before 22.15 does not know it.
  it.runIf(name === 'express 5' && 'zstdCompressSync' in zlib)('a body in zstd', async () => {
    const headers = { 'content-type': 'application/json', 'content-encoding': 'zstd' };
    const body = zlib.zstdCompressSync(JSON.stringify({ name: ATTACK }));
    expect(await send('/json', headers, body)).toBe(403);
    expect([given, ran]).toEqual([[ATTACK], []]);
  });

  it('two charsets: Express 4 takes the last, Express 5 the first', async () => {
    const type = 'application/json; charset=utf-8; charset=utf-7';
    await send('/json', { 'content-type': type }, utf7);
    expect(ran).not.toContain(ATTACK);
    expect(given.includes(ATTACK)).toBe(name === 'express 4');
  });

  it.each<[string, Record<string, string>]>([
    ['/ip', { 'x-forwarded-for': `${ATTACK}, 10.0.0.1` }],
    ['/host', { host: `${ATTACK}:80` }],
    ['/host', { 'x-forwarded-host': `${ATTACK}, a.example` }],
  ])('%s from %j', async (path, headers) => {
    expect(await send(path, headers)).toBe(403);
    expect([given, ran]).toEqual([[ATTACK], []]);
  });

  it.each([
    [`/export/${encodeURIComponent(ATTACK)}.json`, 403],
    [`/export/a.b-c.d.${encodeURIComponent(ATTACK)}.json`, 403],
    [`/between/1-${encodeURIComponent(ATTACK)}`, 403],
    ['/export/a%20report-2.1.json', 200],
    ['/between/2026-2027', 200],
  ])('a parameter that is a part of a segment: %s is %i', async (path, status) => {
    expect(await send(path, {})).toBe(status);
    expect(ran).toHaveLength(status === 200 ? 1 : 0);
  });

  it('one label of the host', async () => {
    expect(await send('/of', { host: `${ATTACK}.app.test` })).toBe(403);
    expect(await send('/of', { host: 'acme.app.test' })).toBe(200);
    expect(ran).toEqual(['acme']);
  });
});
