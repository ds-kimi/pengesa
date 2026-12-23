import type { RequestListener } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { ownedBy } from '@pengesa/core';
import Database from 'better-sqlite3';
import sqlite3 from 'sqlite3';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setTenant, setUser } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';

// The drivers of SQLite take values as a list, by name, by number in an
// object, and mixed. Sequelize binds `{ $1: 7, $2: 'ann' }`.

const TABLE = 'CREATE TABLE notes (id INTEGER, owner TEXT); CREATE TABLE plans (id INT, org TEXT)';
let better: Database.Database;
let native: DatabaseSync;
let callbacks: sqlite3.Database;
let app: TestApp;

const later = (sql: string, values: object) =>
  new Promise((resolve, reject) =>
    callbacks.all(sql, values, (error, rows) => (error ? reject(error) : resolve(rows))),
  );
const NUMBERED = 'SELECT * FROM notes WHERE id = $1 AND owner = $2';
const MIXED = 'SELECT * FROM notes WHERE id = ? AND owner = $owner';
const NAMED_ID = 'SELECT * FROM notes WHERE id = $id AND owner = ?';

const ways: Record<string, (owner: string) => unknown> = {
  'sqlite3-numbered': (owner) => later(NUMBERED, { $1: 1, $2: owner }),
  'sqlite3-insert': (owner) =>
    later('INSERT INTO notes (id, owner) VALUES (NULL, $1)', { $1: owner }),
  'sqlite3-question': (owner) =>
    later('SELECT * FROM notes WHERE id = ? AND owner = ?', { 1: 1, 2: owner }),
  'better-numbered': (owner) => better.prepare(NUMBERED).all({ 1: 1, 2: owner }),
  'better-mixed': (owner) => better.prepare(MIXED).all(1, { owner }),
  'better-list-and-names': (owner) => better.prepare(MIXED).all([1], { owner }),
  'native-numbered': (owner) => native.prepare(NUMBERED).all({ $1: 1, $2: owner }),
  'native-mixed': (owner) => native.prepare(MIXED).all({ owner }, 1),
  'native-named-id': (owner) => native.prepare(NAMED_ID).all({ id: 1 }, owner),
  tenant: (org) => later('SELECT * FROM plans WHERE id = $1 AND org = $2', { $1: 1, $2: org }),
};

const handler =
  (run: (owner: string) => unknown): RequestListener =>
  async (req, res) => {
    await setUser({ id: 'ann' });
    setTenant('ann');
    try {
      await run(param(req.url, 'owner'));
      res.end('ok');
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  };

beforeAll(async () => {
  const routes = Object.entries(ways).map(([name, run]) => [`/${name}`, handler(run)]);
  app = await startApp(
    {
      mode: 'block',
      rules: { 'app.note-owner': 'block', 'tenant.sink': 'block' },
      tenant: { column: 'org', tables: ['plans'] },
    },
    Object.fromEntries(routes),
    { detectors: [ownedBy({ id: 'app.note-owner', table: 'notes', column: 'owner' })] },
  );
  better = new Database(':memory:');
  better.exec(TABLE);
  native = new DatabaseSync(':memory:');
  native.exec(TABLE);
  callbacks = new sqlite3.Database(':memory:');
  await new Promise((done) => callbacks.exec(TABLE, done));
});

afterAll(() => app.server.close());

it.each(Object.keys(ways))('%s: compares the value that is bound', async (name) => {
  app.events.length = 0;
  expect((await app.get(`/${name}?owner=ann`)).status).toBe(200);
  expect(app.events).toEqual([]);
  expect((await app.get(`/${name}?owner=bob`)).status).toBe(403);
});
