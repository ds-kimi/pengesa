import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { guard, pengesa } from '../src/index.ts';
import { recorder, versions } from './support/app.ts';

// `ctx.cookies.get` hands over a cookie as it was sent. Everything else that
// reads cookies decodes them, and so did pengesa: with one escape next to the
// quote, the value it looked for was not the one in the query.

const record = recorder();
const middleware = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block' } },
  { log: false, sinks: record.sinks, onError: record.onError },
);
const db = guard(new Database(':memory:'));
db.exec("CREATE TABLE themes (name TEXT); INSERT INTO themes VALUES ('Dark')");

let server: Server;
afterEach(() => void server.close());

describe.each(Object.entries(versions))('%s, a cookie in a query', (_name, Make) => {
  it.each([
    ["%41' OR '1'='1", 403],
    ["x' OR '1'='1", 403],
    ["\"%41' OR '1'='1\"", 403],
    ['Dark', 200],
    ['50%25', 200],
  ])('%s: %i', async (theme, status) => {
    const app = new Make();
    app.use(middleware as never);
    app.use((ctx) => {
      ctx.body = db
        .prepare(`SELECT name FROM themes WHERE name = '${ctx.cookies.get('theme')}'`)
        .all();
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/`, { headers: { cookie: `theme=${theme}` } });
    expect(res.status).toBe(status);
  });
});
