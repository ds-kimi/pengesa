import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hookReport, install } from '../src/index.ts';
import { type FakePg, fakeApp } from './support/fake-pg.ts';
import { startServer, type TestServer } from './support/server.ts';

// An ORM that pins its own `pg` puts a second copy in its own
// `node_modules`. Both copies are hooked, and the report says which of
// them has really been called.
const app = fakeApp();
const nested = join(app.root, 'node_modules', 'orm', 'node_modules', 'pg');
mkdirSync(join(nested, '..'), { recursive: true });
cpSync(join(app.root, 'node_modules', 'pg'), nested, { recursive: true });
const ormPg = createRequire(join(nested, 'index.js'))('./index.js') as FakePg;
let server: TestServer;

const pgText = () => hookReport().hooks.find((hook) => hook.name === 'pg')?.text;
const send = (copy: string, name: string) =>
  fetch(`${server.url}/?copy=${copy}&name=${encodeURIComponent(name)}`);

beforeAll(async () => {
  install({ mode: 'monitor', rules: { 'sqli.sink': 'block' } }, { root: app.root, log: false });
  server = await startServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const pg = url.searchParams.get('copy') === 'orm' ? ormPg : app.pg;
    const name = url.searchParams.get('name') ?? '';
    const outcome = await new pg.Pool().query(`SELECT * FROM users WHERE name = '${name}'`).then(
      () => 'ran',
      () => 'blocked',
    );
    res.end(outcome);
  });
});

afterAll(async () => {
  await server.close();
  rmSync(app.root, { recursive: true, force: true });
});

describe('two copies of a driver on disk', () => {
  it('prod-x-130: says one copy is unseen while only the other is called', async () => {
    expect(await (await send('app', 'ada')).text()).toBe('ran');
    expect(pgText()).toMatch(/^active \(\d+ calls seen; 2 copies on disk, 1 seen\)$/);
  });

  it('prod-x-131: checks the nested copy and reports plainly once both are called', async () => {
    expect((await send('orm', "x' OR '1'='1")).status).toBe(403);
    expect(pgText()).toMatch(/^active \(\d+ calls seen\)$/);
  });
});
