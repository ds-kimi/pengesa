import Database from 'better-sqlite3';
import { SCHEMA } from './schema';
import { seed } from './seed';

type Db = InstanceType<typeof Database>;

// Next may load this module once per route bundle; the global keeps one
// database per process.
const KEY = Symbol.for('fernhill.db');

function open(): Db {
  const db = new Database(':memory:');
  db.exec(SCHEMA);
  seed(db);
  return db;
}

export function db(): Db {
  const store = globalThis as { [KEY]?: Db };
  store[KEY] ??= open();
  return store[KEY];
}
