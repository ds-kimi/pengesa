import childProcess, { exec } from 'node:child_process';
import fs, { readFileSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import vm from 'node:vm';
import { createClient } from '@libsql/client';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { drizzle as drizzleLibsql } from 'drizzle-orm/libsql';
import sqlite3 from 'sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guard } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { attack, linesOf, type Planted, routesOf } from '../support/planted/planted.ts';
import { ATTACK } from '../support/probe.ts';

const SEED = 'CREATE TABLE users (name TEXT)';
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
let better: Database.Database;
let builtin: DatabaseSync;
let libsql: ReturnType<typeof createClient>;
let three: sqlite3.Database;

const QUERIES: Planted = {
  'better-sqlite3': (v) => better.prepare(unsafe(v)).all(), // at better-sqlite3
  'node-sqlite': (v) => builtin.prepare(unsafe(v)).all(), // at node-sqlite
  libsql: (v) => libsql.execute(unsafe(v)), // at libsql
  sqlite3: (v) => new Promise((done) => three.all(unsafe(v), done)), // at sqlite3
  'after-await': async (v) => {
    await tick();
    await libsql.execute(unsafe(v)); // at after-await
  },
  'drizzle-sync': (v) => drizzle(better).all(sql.raw(unsafe(v))), // at drizzle-sync
};

/** Drizzle sends a query when it is awaited, which can be far from where it was written. */
const LATE: Planted = {
  'drizzle-async': async (v) => {
    await drizzleLibsql(libsql).all(sql.raw(unsafe(v))); // at drizzle-async
  },
};

const COMMANDS: Planted = {
  exec: (v) => new Promise((done) => exec(`echo ${v}`, done)), // at exec
  promisified: (v) => promisify(exec)(`echo ${v}`), // at promisified
  execSync: (v) => childProcess.execSync(`echo ${v}`), // at execSync
  spawnSync: (v) => childProcess.spawnSync('sh', ['-c', `echo ${v}`]), // at spawnSync
};

const CODE: Planted = {
  function: (v) => new Function(`return "${v}"`)(), // at function
  vm: (v) => vm.runInNewContext(`"${v}"`), // at vm
};

const FILES: Planted = {
  readFileSync: (v) => readFileSync(`docs/${v}`), // at readFileSync
  readFile: (v) => readFile(`docs/${v}`), // at readFile
  open: async (v) => (await open(`docs/${v}`)).close(), // at open
  stream: (v) => fs.createReadStream(`docs/${v}`).destroy(), // at stream
};

const CONNECTIONS: Planted = {
  fetch: (v) => fetch(v), // at fetch
  http: (v) => new Promise((done) => http.get(v, done).on('error', done)), // at http
  net: (v) =>
    new Promise((done) => {
      const socket = net.connect(Number(new URL(v).port), new URL(v).hostname, () => done(0)); // at net
      socket.on('error', done).unref();
    }),
};

let app: TestApp;
let internal: http.Server;
let url: string;
const lines = linesOf(fileURLToPath(import.meta.url));

beforeAll(async () => {
  app = await startApp(
    { mode: 'monitor' },
    routesOf({ ...QUERIES, ...LATE, ...COMMANDS, ...CODE, ...FILES, ...CONNECTIONS }),
  );
  better = new Database(':memory:');
  builtin = guard(new DatabaseSync(':memory:'));
  libsql = createClient({ url: ':memory:' });
  three = new sqlite3.Database(':memory:');
  better.exec(SEED);
  builtin.exec(SEED);
  internal = http.createServer((_req, res) => res.end('INTERNAL'));
  await new Promise<void>((resolve) => internal.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(internal.address() as net.AddressInfo).port}/`;
});
afterAll(async () => {
  internal.closeAllConnections();
  internal.close();
  libsql.close();
  await app.server.close();
});

describe('the line that made the call', () => {
  const kinds: [Planted, () => string][] = [
    [QUERIES, () => ATTACK],
    [COMMANDS, () => 'x; echo y'],
    [CODE, () => 'x" + 1 + "'],
    [FILES, () => '../package.json'],
    [CONNECTIONS, () => url],
  ];
  for (const [planted, value] of kinds)
    it.each(Object.keys(planted))('%s', async (name) => {
      const { at, expected } = await attack(app, lines, name, value());
      expect(at).toBe(expected);
    });

  it('is not told for a query sent later than it was written', async () => {
    expect((await attack(app, lines, 'drizzle-async', ATTACK)).at).toBeUndefined();
  });

  it('comes with those that led to it, without repeating one', async () => {
    const [HELPER, ROUTE] = [
      /^packages\/node\/test\/support\/planted\/planted\.ts:\d+$/,
      'execSync',
    ];
    const direct = await attack(app, lines, ROUTE, 'x; echo y');
    expect(direct.via).toEqual([expect.stringMatching(HELPER), ...(direct.via ?? []).slice(1)]);
    expect(new Set(direct.via).size).toBe(direct.via?.length);
    expect(direct.via?.length).toBeLessThanOrEqual(3);
  });
});
