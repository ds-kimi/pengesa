import { rmSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { install } from '../src/index.ts';
import { type FakePool, fakeApp } from './support/fake-pg.ts';
import { startServer, type TestServer } from './support/server.ts';

// The server tells every connection how it reads a backslash in a plain
// string. A value that ends in a backslash, correctly written with its
// quotes doubled, is harmless on a server with standard strings and an
// injection on one without.

const app = fakeApp();
let server: TestServer;
let pool: FakePool;

const escaped = (name: string) =>
  `SELECT * FROM users WHERE name = '${name.replaceAll("'", "''")}' AND role = 'user'`;

beforeAll(async () => {
  install({ mode: 'block', rules: { 'sqli.sink': 'block' } }, { root: app.root, log: false });
  server = await startServer(async (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
    await pool.query(escaped(name)).catch(() => undefined);
    res.end('done');
  });
});

afterAll(async () => {
  await server.close();
  rmSync(app.root, { recursive: true, force: true });
});

beforeEach(() => {
  app.pg.Client.sent.length = 0;
});

const send = (name: string) => fetch(`${server.url}/?name=${encodeURIComponent(name)}`);

describe('standard_conforming_strings reported by the server', () => {
  it('lets a trailing backslash through when the server reads it as a character', async () => {
    app.pg.Client.strings = 'on';
    pool = new app.pg.Pool();
    await send('C:\\Users\\ada\\');
    expect(app.pg.Client.sent).toHaveLength(1);
  });

  it('stops it once a connection reports that backslashes escape', async () => {
    app.pg.Client.strings = 'off';
    pool = new app.pg.Pool();
    await send('C:\\Users\\ada\\');
    expect(app.pg.Client.sent).toEqual([]);
  });
});
