import { DatabaseSync } from 'node:sqlite';
import { fill } from './fill';
import { TABLES } from './tables';

// One database per process, however many bundles load this module.
const KEY = Symbol.for('northgate.db');

function create(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(TABLES);
  fill(db);
  return db;
}

export function database(): DatabaseSync {
  const store = globalThis as { [KEY]?: DatabaseSync };
  store[KEY] ??= create();
  return store[KEY];
}

export function one<T>(sql: string, ...values: Array<string | number | null>): T | undefined {
  return database()
    .prepare(sql)
    .get(...values) as T | undefined;
}

export function many<T>(sql: string, ...values: Array<string | number | null>): T[] {
  return database()
    .prepare(sql)
    .all(...values) as T[];
}

export function run(sql: string, ...values: Array<string | number | null>): number {
  return Number(
    database()
      .prepare(sql)
      .run(...values).changes,
  );
}
