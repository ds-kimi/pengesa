import { once } from 'node:events';
import http2 from 'node:http2';
import net from 'node:net';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, pengesa } from '../src/index.ts';
import { ATTACK, recorder, versions } from './support/app.ts';

// Round 5, against a Fastify application: its own query parser, a parser
// for any content type, a wildcard route, and HTTP/2.

const record = recorder();
const plugin = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block' } },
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

async function start(make: (typeof versions)[string], options: object = {}) {
  const app = make(options);
  await app.register(plugin as never);
  app.addContentTypeParser('*', { parseAs: 'string' }, (_req, body, done) => done(null, body));
  app.get('/users', async (request) => find((request.query as { name?: string }).name));
  app.get('/files/*', async (request) => find((request.params as { '*': string })['*']));
  app.post('/any', async (request) =>
    find((JSON.parse(request.body as string) as { name: string }).name),
  );
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, url };
}

describe.each(Object.entries(versions))('round 5: %s', (_name, make) => {
  let running: Awaited<ReturnType<typeof start>>;
  beforeAll(async () => {
    running = await start(make);
  });
  afterAll(() => running.app.close());
  beforeEach(() => {
    ran.length = 0;
  });

  async function raw(text: string): Promise<void> {
    const socket = net.connect(Number(new URL(running.url).port), '127.0.0.1');
    socket.end(text);
    socket.resume();
    await once(socket, 'close');
  }

  it('prod-x-093 JSON under application/octet-stream, parser that takes any type', async () => {
    await fetch(`${running.url}/any`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: JSON.stringify({ name: ATTACK }),
    });
    expect(ran).toEqual([]);
  });

  it('prod-x-094 a broken escape in the query, which the query parser leaves as sent', async () => {
    await raw(`GET /users?name=%ff'+OR+'1'='1 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    expect(ran.filter((sql) => sql.includes(' OR '))).toEqual([]);
  });

  it('a query after `#`, which Fastify reads and a browser never sends', async () => {
    await raw(`GET /users#name=x'%20OR%20'1'='1 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    await raw(`GET /users;name=x'%20OR%20'1'='1 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    expect(ran.filter((sql) => sql.includes(' OR '))).toEqual([]);
    await raw('GET /users#name=ann HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
    expect(ran.at(-1)).toContain("'ann'");
  });

  it('prod-x-095 a wildcard route that takes the rest of the path', async () => {
    await fetch(`${running.url}/files/${encodeURIComponent(ATTACK)}`);
    expect(ran).toEqual([]);
  });

  it('prod-x-096 the same application served over HTTP/2', async () => {
    const h2 = await start(make, { http2: true });
    const client = http2.connect(h2.url);
    const stream = client.request({ ':path': `/users?name=${encodeURIComponent(ATTACK)}` });
    stream.resume();
    await once(stream, 'close');
    client.close();
    await h2.app.close();
    expect(ran).toEqual([]);
  });
});
