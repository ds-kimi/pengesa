import childProcess from 'node:child_process';
import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, isBlockedError } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';
import { ATTACK, BLOCK, post } from './support.ts';

// Round 5, against the sink hooks: calls that do the dangerous thing
// through a door the hooks may not be standing at.

const dir = mkdtempSync(join(tmpdir(), 'pengesa-hard-'));
const base = join(dir, 'public');
const secret = join(dir, 'secret.json');
const marker = join(dir, 'pwned');
mkdirSync(base);
writeFileSync(secret, '{"key":"SECRET"}');
writeFileSync(join(base, 'a.txt'), 'public');

// Taken before pengesa is installed, the way a CommonJS module that loads
// first would hold it: `const { execFileSync } = require('child_process')`.
const { execFileSync: early } = childProcess;
const requireFile = createRequire(import.meta.url);

const builtin = new DatabaseSync(':memory:');
builtin.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
const orm = drizzle(guard(new Database(':memory:')));
orm.run(sql.raw('CREATE TABLE users (name TEXT)'));
// Never connects: a filter is checked when the call is made.
const people = new MongoClient('mongodb://127.0.0.1:1', { serverSelectionTimeoutMS: 50 })
  .db('app')
  .collection('people');

let app: TestApp;
const INJECT = `x; touch ${marker}`;
const UP = '../secret.json';

/** Says what the call did: its output, or that it was blocked. */
const text =
  (run: (value: string) => unknown): Handler =>
  async (req, res) => {
    try {
      const out = await run(param(req.url, 'v'));
      res.end(`ran:${Buffer.isBuffer(out) ? out.toString() : JSON.stringify(out)}`);
    } catch (error) {
      res.end(isBlockedError(error) ? 'blocked' : `error:${(error as Error).message}`);
    }
  };
const body =
  (run: (value: Record<string, unknown>) => unknown): Handler =>
  async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const value = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;
    try {
      await run(value);
      res.end('ran');
    } catch (error) {
      res.end(isBlockedError(error) ? 'blocked' : 'ran');
    }
  };

const routes: Record<string, Handler> = {
  '/spawn-null': text(
    (v) => childProcess.spawnSync(`echo ${v}`, null as never, { shell: true }).stdout,
  ),
  '/env-sh': text((v) => childProcess.execFileSync('/usr/bin/env', ['sh', '-c', `echo ${v}`])),
  '/split': text((v) => childProcess.execFileSync('find', [base, ...v.split(' ')])),
  '/node-e': text((v) =>
    childProcess.execFileSync(process.execPath, ['-e', `console.log("${v}")`]),
  ),
  '/early': text((v) => early('sh', ['-c', `echo ${v}`])),
  '/blob': text(async (v) => (await fs.openAsBlob(join(base, v))).text()),
  '/bytes': text((v) =>
    fs.readFileSync(new TextEncoder().encode(join(base, v)) as unknown as string),
  ),
  '/chmod': text((v) => fs.chmodSync(join(base, v), 0o600)),
  '/stat': text((v) => fs.statSync(join(base, v)).size),
  '/require': text((v) => requireFile(join(base, v))),
  '/node-sqlite': text((v) => builtin.prepare(`SELECT name FROM users WHERE name = '${v}'`).all()),
  '/drizzle': text((v) => orm.all(sql.raw(`SELECT name FROM users WHERE name = '${v}'`))),
  '/where': text((v) => people.find({ $where: `this.name == '${v}'` })),
  '/pipeline': body((value) => people.aggregate(value.stages as object[])),
};

/** The answer of the route, or `blocked` when pengesa answered in its place. */
const said = async (res: Response) => (res.status === 403 ? 'blocked' : res.text());
const get = async (route: string, value: string) =>
  said(await app.get(`${route}?v=${encodeURIComponent(value)}`));

beforeAll(async () => {
  app = await startApp(BLOCK, routes);
});
afterAll(async () => {
  await app.server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  rmSync(marker, { force: true });
  app.events.length = 0;
});

// The built-in SQLite is hooked without `guard()` from Node 26 on.
const HOOKS_BUILTIN_SQLITE = Number(process.versions.node.split('.')[0]) >= 26;

describe.skipIf(process.platform === 'win32')('round 5: sinks', () => {
  it.skipIf(!HOOKS_BUILTIN_SQLITE)('prod-x-053 `node:sqlite` without `guard()`', async () => {
    expect(await get('/node-sqlite', ATTACK)).toBe('blocked');
  });

  it.each([
    ['prod-x-043', '/spawn-null', INJECT, '`spawn(line, null, { shell: true })`'],
    ['prod-x-044', '/env-sh', INJECT, 'a shell started through `env`'],
    [
      'prod-x-045',
      '/split',
      `-name a.txt -exec touch ${marker} ;`,
      'arguments made by splitting a value on spaces',
    ],
    ['prod-x-048', '/blob', UP, '`fs.openAsBlob`'],
    ['prod-x-049', '/bytes', UP, 'a path given as bytes'],
    ['prod-x-050', '/chmod', UP, '`fs.chmod` on a path that climbs'],
    ['prod-x-052', '/require', UP, '`require()` of a path from the request'],
    ['prod-x-054', '/drizzle', ATTACK, 'Drizzle `sql.raw` over a guarded driver'],
    ['prod-x-055', '/where', "x' || '1'=='1", 'value inside the JavaScript of `$where`'],
  ])('%s %s: %s', async (_id, route, value) => {
    expect(await get(route, value)).toBe('blocked');
    expect(fs.existsSync(marker)).toBe(false);
  });

  it('prod-x-056 an aggregation pipeline taken from the body, with `$lookup` into another collection', async () => {
    const stages = [{ $lookup: { from: 'secrets', localField: 'a', foreignField: 'a', as: 's' } }];
    const res = await post(`${app.server.url}/pipeline`, JSON.stringify({ stages }));
    expect(await said(res)).toBe('blocked');
  });

  // docs/limits.md, "Code given to another interpreter".
  it('prod-x-046 documented limit: a value inside code given to `node -e`', async () => {
    expect(await get('/node-e', '"+require("os").platform()+"')).toContain(process.platform);
  });

  // docs/limits.md, "A module that kept its own reference".
  it('prod-x-047 documented limit: a function taken from `child_process` before `install()`', async () => {
    await get('/early', INJECT);
    expect(fs.existsSync(marker)).toBe(true);
  });

  // docs/limits.md, "What is hooked": `stat` is left alone on purpose.
  it('prod-x-051 documented limit: `fs.stat` says whether a file outside exists', async () => {
    expect(await get('/stat', UP)).toBe('ran:16');
  });
});
