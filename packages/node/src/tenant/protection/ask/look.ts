import { AsyncResource } from 'node:async_hooks';
import { getRuntime } from '../../../runtime/runtime.ts';
import type { Database } from '../note/database.ts';
import { ask, isFree, type Pool } from './connection.ts';

/** After the query that made it wanted, so that the application goes first. */
const DELAY_MS = 100;
/** Between two tries that found no connection free. */
const SOON_MS = 500;
/** Between two answers, or after a failure. */
const LATER_MS = 60_000;
const MOST_FAILURES = 3;
// Made while the module loads: what runs in it belongs to no request, of
// pengesa or of any other tool that follows requests.
const outside = new AsyncResource('pengesa.tenant');
async function look(database: Database, setting: string): Promise<void> {
  const pool = database.pool?.deref() as Pool | undefined;
  try {
    const facts = pool && isFree(pool, database) ? await ask(pool, setting) : undefined;
    database.next = Date.now() + (facts ? LATER_MS : SOON_MS);
    if (!facts) database.missed++;
    else {
      database.facts = facts;
      const names = new Set(facts.tables.map(({ name }) => name));
      const absent = [...database.used.values()].filter(({ name }) => !names.has(name));
      database.absent = new Set(absent.map(({ path }) => path));
      database.failures = 0;
      delete database.failure;
    }
  } catch (error) {
    const { code } = error as { code?: unknown };
    database.failure = typeof code === 'string' ? code : 'no answer';
    database.next = ++database.failures < MOST_FAILURES ? Date.now() + LATER_MS : Infinity;
  } finally {
    database.asking = false;
  }
}

/** Asks the database what protects its tables: later, outside the request, and never awaited. */
export function lookLater(database: Database): void {
  const setting = getRuntime()?.config.tenant?.setting;
  if (!setting || database.asking || !database.pool || Date.now() < database.next) return;
  database.asking = true;
  outside.runInAsyncScope(() => {
    setTimeout(() => void look(database, setting), DELAY_MS).unref();
  });
}
