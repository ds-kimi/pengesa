import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { drizzle as drizzleMysql } from 'drizzle-orm/mysql2';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { MongoClient } from 'mongodb';
import mysql from 'mysql';
import mysql2 from 'mysql2';
import mysql2Promise from 'mysql2/promise';
import pg from 'pg';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMongo } from '../../../../tests/support/mongo.ts';
import { startMysql } from '../../../../tests/support/mysql.ts';
import { dockerAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { guard } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { attack, linesOf, type Planted, routesOf } from '../support/planted/planted.ts';
import { ATTACK } from '../support/probe.ts';

// The line an event names, with real servers: a driver that waits for a
// connection sends the query from a callback, where the caller is gone.

const SEED = 'CREATE TABLE users (name VARCHAR(64));';
// The classic driver predates `caching_sha2_password`, MySQL 8's default.
const MYSQL_SEED = `ALTER USER 'root'@'%' IDENTIFIED WITH mysql_native_password BY 'pw'; ${SEED}`;
const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
let pool: pg.Pool;
let narrow: pg.Pool;
let tagged: ReturnType<typeof postgres>;
let my: mysql.Pool;
let my2: mysql2.Pool;
let my2Promise: mysql2Promise.Pool;
let narrow2: mysql2.Pool;
let mongo: MongoClient;
const stops: (() => unknown)[] = [];

const POSTGRES: Planted = {
  'pg-pool': (v) => pool.query(unsafe(v)), // at pg-pool
  'pg-callback': (v) => new Promise((done) => pool.query(unsafe(v), done)), // at pg-callback
  'pg-client': async (v) => {
    const client = await pool.connect();
    await client.query(unsafe(v)).finally(() => client.release()); // at pg-client
  },
  'pg-waiting': async (v) => {
    const first = await narrow.connect();
    const waiting = narrow.query(unsafe(v)); // at pg-waiting
    first.release();
    await waiting;
  },
};

/** Sent when awaited, so no line of the app is known: the one that awaits could be told instead. */
const LATE: Planted = {
  postgres: (v) => tagged.unsafe(unsafe(v)), // at postgres
  'postgres-await': async (v) => {
    await tagged.unsafe(unsafe(v)); // at postgres-await
  },
  // Sent once the pool has a connection, from a callback of its own.
  mysql: (v) => new Promise((done) => my.query(unsafe(v), done)), // at mysql
  'mysql-waiting': (v) =>
    new Promise((done) => {
      my.getConnection((_failed, first) => {
        my.query(unsafe(v), done); // at mysql-waiting
        first.release();
      });
    }),
  'drizzle-pg': async (v) => {
    await drizzlePg(pool).execute(sql.raw(unsafe(v))); // at drizzle-pg
  },
  'drizzle-catch': (v) => drizzlePg(pool).execute(sql.raw(unsafe(v))), // at drizzle-catch
  'drizzle-postgres': async (v) => {
    await drizzlePostgres(tagged).execute(sql.raw(unsafe(v))); // at drizzle-postgres
  },
};

const MYSQL: Planted = {
  mysql2: (v) => new Promise((done) => my2.query(unsafe(v), done)), // at mysql2
  'mysql2-waiting': async (v) => {
    const first = await narrow2.promise().getConnection();
    const waiting = new Promise((done) => narrow2.query(unsafe(v), done)); // at mysql2-waiting
    first.release();
    await waiting;
  },
  'mysql2-promise': (v) => my2Promise.query(unsafe(v)), // at mysql2-promise
  'mysql2-connection': async (v) => {
    const connection = await my2Promise.getConnection();
    await connection.query(unsafe(v)).finally(() => connection.release()); // at mysql2-connection
  },
  'drizzle-mysql2': async (v) => {
    await drizzleMysql(my2Promise).execute(sql.raw(unsafe(v))); // at drizzle-mysql2
  },
};

const MONGO: Planted = {
  'mongo-find': (v) => mongo.db().collection('users').find({ $where: v }).toArray(), // at mongo-find
  'mongo-one': (v) => mongo.db().collection('users').findOne({ $where: v }), // at mongo-one
};

let app: TestApp;
const lines = linesOf(fileURLToPath(import.meta.url));

async function startAll(): Promise<void> {
  const [one, two, three] = await Promise.all([
    startPostgres(SEED),
    startMysql(MYSQL_SEED, ['--mysql-native-password=ON']),
    startMongo(),
  ]);
  stops.push(one.stop, two.stop, three.stop);
  app = await startApp({ mode: 'monitor' }, routesOf({ ...POSTGRES, ...MYSQL, ...MONGO, ...LATE }));
  pool = new pg.Pool({ connectionString: one.url });
  narrow = new pg.Pool({ connectionString: one.url, max: 1 });
  tagged = postgres(one.url);
  my = mysql.createPool(`${two.url}?connectionLimit=1`);
  my2 = mysql2.createPool(two.url);
  my2Promise = mysql2Promise.createPool(two.url);
  narrow2 = mysql2.createPool({ uri: two.url, connectionLimit: 1 });
  mongo = guard(await new MongoClient(three.url).connect());
  stops.unshift(
    () => app.server.close(),
    () => Promise.all([pool.end(), narrow.end(), tagged.end(), mongo.close()]),
    () =>
      Promise.all([
        my2Promise.end(),
        narrow2.promise().end(),
        new Promise((r) => my.end(r)),
        new Promise((r) => my2.end(r)),
      ]),
  );
}

describe.skipIf(!dockerAvailable())('the line that made the call, with real servers', () => {
  beforeAll(startAll);
  afterAll(async () => {
    for (const stop of stops) await stop();
  });

  it.each(Object.keys({ ...POSTGRES, ...MYSQL }))('%s', async (name) => {
    const { at, expected } = await attack(app, lines, name, ATTACK);
    expect(at).toBe(expected);
  });

  it.each(Object.keys(LATE))('%s names no line', async (name) => {
    const { at } = await attack(app, lines, name, ATTACK);
    expect(at).toBeUndefined();
  });

  it.each(Object.keys(MONGO))('%s', async (name) => {
    const { at, expected } = await attack(app, lines, name, "this.name == 'x' || true");
    expect(at).toBe(expected);
  });
});
