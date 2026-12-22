import { once } from 'node:events';
import net, { type AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, pengesa, pengesaErrors } from '../src/index.ts';
import { ATTACK, recorder, versions } from './support/app.ts';

// Round 5, against a Hono application on Node: Hono's own decoder for the
// query, and its body helpers, which do not look at the content type.

const record = recorder();
const middleware = pengesa(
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

describe.each(Object.entries(versions))('round 5: %s', (_name, Hono) => {
  let server: ReturnType<typeof serve>;
  let url: string;
  beforeAll(async () => {
    const app = new Hono();
    app.use(middleware);
    app.onError(pengesaErrors(() => new Response('crash', { status: 500 })));
    app.get('/users', (c) => c.json(find(c.req.query('name'))));
    app.post('/json', async (c) => c.json(find(((await c.req.json()) as { name: string }).name)));
    app.post('/form', async (c) => c.json(find((await c.req.parseBody()).name)));
    server = await new Promise((resolve) => {
      const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(() => resolve(undefined))));
  beforeEach(() => {
    ran.length = 0;
  });

  it('prod-x-097 a broken escape in the query: Hono decodes the rest and keeps it', async () => {
    const socket = net.connect(Number(new URL(url).port), '127.0.0.1');
    socket.end(
      `GET /users?name=%ff%27+OR+%271%27=%271 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`,
    );
    socket.resume();
    await once(socket, 'close');
    expect(ran.filter((sql) => sql.includes(' OR '))).toEqual([]);
  });

  it('prod-x-098 JSON under application/octet-stream, read with `c.req.json()`', async () => {
    await fetch(`${url}/json`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: JSON.stringify({ name: ATTACK }),
    });
    expect(ran).toEqual([]);
  });

  it.each([
    ['prod-x-133', 'application/x-www-form-urlencoded'],
    ['prod-x-134', 'multipart/form-data; boundary=x'],
    ['prod-x-135', 'application/json; charset=utf-16'],
    ['prod-x-136', 'application/json; charset=utf-7'],
  ])('%s JSON under %s, read with `c.req.json()`', async (_, type) => {
    const send = (name: string) =>
      fetch(`${url}/json`, {
        method: 'POST',
        headers: { 'content-type': type },
        body: new TextEncoder().encode(JSON.stringify({ name })),
      });
    expect((await send(ATTACK)).status).toBe(403);
    expect(ran).toEqual([]);
    expect(await (await send('ann')).json()).toEqual([{ name: 'ann' }]);
  });

  it('prod-x-137 JSON with a broken byte under an image type', async () => {
    const text = new TextEncoder().encode(`{"name":${JSON.stringify(ATTACK)},"x":"`);
    const body = new Uint8Array([...text, 0xff, 0x22, 0x7d]);
    await fetch(`${url}/json`, { method: 'POST', headers: { 'content-type': 'image/png' }, body });
    expect(ran).toEqual([]);
  });

  it('prod-x-099 a multipart field read with `c.req.parseBody()`', async () => {
    const form = new FormData();
    form.set('name', ATTACK);
    await fetch(`${url}/form`, { method: 'POST', body: form });
    expect(ran).toEqual([]);
  });
});
