import { once } from 'node:events';
import type { Server } from 'node:http';
import net, { type AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import busboy from 'busboy';
import type { Express, Request } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, pengesa, pengesaErrors } from '../src/index.ts';
import { ATTACK, recorder, versions } from './support/app.ts';

// Round 5, against an Express application with the parsers people use:
// what `qs`, `body-parser` and `busboy` hand the route is what has to match.

const record = recorder();
const middleware = pengesa(
  {
    mode: 'block',
    rules: { 'sqli.sink': 'block' },
    rateLimits: [{ id: 'login', path: '/login', limit: 3, window: '1m' }],
  },
  { log: false, sinks: record.sinks, onError: record.onError },
);

const ran: string[] = [];
const db = guard(new Database(':memory:'));
db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
function find(name: unknown): unknown[] {
  const sql = `SELECT name FROM users WHERE name = '${String(name)}'`;
  const rows = db.prepare(sql).all();
  ran.push(sql);
  return rows;
}

/** Fields of a multipart form, read with busboy as multer does. */
function fieldsOf(req: Request, done: (fields: Record<string, string>) => void): void {
  const fields: Record<string, string> = {};
  const parser = busboy({ headers: req.headers });
  parser.on('field', (name, value) => {
    fields[name] = value;
  });
  parser.on('close', () => done(fields));
  req.pipe(parser);
}

function routes(make: (typeof versions)[string]): Express {
  const app = make();
  app.use(middleware);
  const name = (body: unknown) => (body as { name?: unknown } | undefined)?.name;
  app.get('/users', (req, res) => void res.json(find(req.query.name)));
  app.get('/users/:name', (req, res) => void res.json(find(req.params.name)));
  app.post('/json', make.json(), (req, res) => void res.json(find(name(req.body))));
  app.post('/any', make.json({ type: '*/*' }), (req, res) => void res.json(find(name(req.body))));
  app.post('/form', make.urlencoded({ extended: true }), (req, res) => {
    res.json(find(name(req.body)));
  });
  app.post('/text', make.text({ type: '*/*' }), (req, res) => {
    res.json(find(name(JSON.parse(req.body as string))));
  });
  app.post('/upload', (req, res, next) => {
    fieldsOf(req, (fields) => {
      try {
        res.json(find(fields.name));
      } catch (error) {
        next(error);
      }
    });
  });
  app.post('/login', (_req, res) => void res.send('ok'));
  app.use(pengesaErrors());
  return app;
}

describe.each(Object.entries(versions))('round 5: %s', (_name, make) => {
  let server: Server;
  let url: string;
  beforeAll(async () => {
    server = await new Promise((resolve) => {
      const listening = routes(make).listen(0, '127.0.0.1', () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));
  beforeEach(() => {
    ran.length = 0;
  });

  const post = (path: string, body: string | Uint8Array, type: string) =>
    fetch(`${url}${path}`, { method: 'POST', headers: { 'content-type': type }, body });
  /** A request written by hand: `fetch` would encode the quotes. */
  async function raw(text: string): Promise<void> {
    const socket = net.connect(Number(new URL(url).port), '127.0.0.1');
    socket.end(text);
    socket.resume();
    await once(socket, 'close');
  }
  const multipart = `--b\r\nContent-Disposition: form-data; name="name"\r\n\r\n${ATTACK}\r\n--b--\r\n`;
  const utf7 = JSON.stringify({ name: ATTACK }).replace(/'/g, '+ACc-');

  const attempts: Array<[string, string, () => Promise<unknown>]> = [
    [
      'prod-x-084',
      'a multipart form read with busboy',
      () => post('/upload', multipart, 'multipart/form-data; boundary=b'),
    ],
    [
      'prod-x-085',
      'a list in the query, turned into text by the route',
      () => fetch(`${url}/users?name[]=${encodeURIComponent(ATTACK)}`),
    ],
    [
      'prod-x-086',
      'a broken escape in the query, which qs leaves as sent',
      () => raw(`GET /users?name=%ff'+OR+'1'='1 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`),
    ],
    [
      'prod-x-087',
      'JSON in UTF-7 through body-parser',
      () => post('/json', utf7, 'application/json; charset=utf-7'),
    ],
    [
      'prod-x-088',
      'a broken escape in a form body',
      () => post('/form', "name=%ff'+OR+'1'='1", 'application/x-www-form-urlencoded'),
    ],
    [
      'prod-x-089',
      'a route parameter, percent-encoded',
      () => fetch(`${url}/users/${encodeURIComponent(ATTACK)}`),
    ],
    [
      'prod-x-090',
      'JSON in UTF-16 through a text parser',
      () =>
        post(
          '/text',
          Buffer.from(JSON.stringify({ name: ATTACK }), 'utf16le'),
          'text/plain; charset=utf-16le',
        ),
    ],
    [
      'prod-x-091',
      'JSON under an image type, parser that takes any type',
      () => post('/any', JSON.stringify({ name: ATTACK }), 'image/png'),
    ],
  ];

  it.each(attempts)('%s %s', async (_id, _idea, send) => {
    await send();
    // Express 5 does not read `name[]` as a list: its query runs, harmless.
    expect(ran.filter((sql) => sql.includes(' OR '))).toEqual([]);
  });

  it('prod-x-092 rate limit: the path in capitals and with a trailing slash', async () => {
    const statuses: number[] = [];
    for (const path of ['/login', '/LOGIN', '/login/', '/Login', '/LOGIN/', '/login'])
      statuses.push((await post(path, '', 'text/plain')).status);
    expect(statuses.slice(3)).toEqual([429, 429, 429]);
  });
});
