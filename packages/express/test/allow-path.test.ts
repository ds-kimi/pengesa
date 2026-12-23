import type { Server } from 'node:http';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guard, pengesa, pengesaErrors } from '../src/index.ts';
import { ATTACK, recorder, versions } from './support/app.ts';

// An entry for one route must not switch the rules off on another one that
// Express runs for a different spelling of the same address.

const record = recorder();
const middleware = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block' }, allow: [{ path: '/health' }] },
  { log: false, sinks: record.sinks, onError: record.onError },
);
const db = guard(new Database(':memory:'));
db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann')");

describe.each(Object.entries(versions))('an allowed path: %s', (_name, make) => {
  let server: Server;
  beforeAll(async () => {
    const app = make();
    app.use(middleware);
    app.use((req, res) => {
      const name = String(req.query.name);
      res.json(db.prepare(`SELECT name FROM users WHERE name = '${name}'`).all());
    });
    app.use(pengesaErrors());
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  const status = (path: string): Promise<number | undefined> =>
    new Promise((resolve, reject) => {
      const { port } = server.address() as AddressInfo;
      const options = { port, path: `${path}?name=${encodeURIComponent(ATTACK)}` };
      http.get(options, (res) => resolve(res.resume().statusCode)).on('error', reject);
    });

  it('a long row of stars does not end the reading of the path', async () => {
    record.errors.length = 0;
    expect([await status(`/${'*'.repeat(9_000)}`), record.errors]).toEqual([403, []]);
  });

  it.each(['/%68ealth', '/%2568ealth', '//health'])('does not open %s', async (path) => {
    expect(await status(path)).toBe(403);
  });

  it.each(['/health', '/health/'])('opens %s', async (path) => {
    expect(await status(path)).toBe(200);
  });
});
