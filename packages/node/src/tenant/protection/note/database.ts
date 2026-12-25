import type { TableRef } from '@pengesa/core';
import { getRuntime, state } from '../../../runtime/runtime.ts';
import type { Facts } from '../ask/catalog.ts';

/** One database as one user, whatever pool or client the application reaches it by. */
export interface Database {
  /** The last pool seen for it; not kept alive by this. */
  pool?: WeakRef<object>;
  /** Tables that queries with a tenant used, by the name they wrote. */
  readonly used: Map<string, TableRef>;
  /** Those the last answer did not have: not asked for again. */
  absent: ReadonlySet<string>;
  facts?: Facts;
  /** Why the last try brought no answer. */
  failure?: string;
  failures: number;
  /** Tries that found no connection free. */
  missed: number;
  /** No try before this time, in ms. */
  next: number;
  asking: boolean;
  /** The app changes role: who runs a query is not who asked. */
  switchesRole: boolean;
  /** The app changes `search_path`: a name without its schema may be another table. */
  switchesPath: boolean;
  /** Problems that are not sure, told once. */
  readonly told: Set<string>;
}

interface Databases {
  all: Map<string, Database>;
  ofClient: WeakMap<object, Database>;
}

/** What `pg` keeps on a client, native or not. */
interface Client {
  host?: unknown;
  port?: unknown;
  database?: unknown;
  user?: unknown;
  connectionParameters?: { options?: unknown };
}

const SLOT = 'node.tenant.databases';
/** An app that opens a database for each customer is followed up to here. */
const MOST = 100;

function databases(): Databases {
  const slots = state().slots;
  let known = slots.get(SLOT) as Databases | undefined;
  if (!known) {
    known = { all: new Map(), ofClient: new WeakMap() };
    slots.set(SLOT, known);
  }
  return known;
}

export function allDatabases(): Database[] {
  return [...databases().all.values()];
}

const newDatabase = (): Database => ({
  ...{
    used: new Map(),
    absent: new Set<string>(),
    told: new Set(),
    failures: 0,
    missed: 0,
    next: 0,
  },
  ...{ asking: false, switchesRole: false, switchesPath: false },
});

/** The database a client is connected to, or undefined past the limit. */
export function databaseOf(client: object): Database | undefined {
  const { all, ofClient } = databases();
  const known = ofClient.get(client);
  if (known) return known;
  const { host, port, database, user, connectionParameters } = client as Client;
  const key = JSON.stringify(
    [host, port, database, user, connectionParameters?.options].map((part) => String(part ?? '')),
  );
  let found = all.get(key);
  if (!found) {
    if (all.size >= MOST) return undefined;
    found = newDatabase();
    all.set(key, found);
  }
  ofClient.set(client, found);
  return found;
}

/** With `tenant.setting`, notes the pool that handed `client` out: pengesa asks through it. */
export function notePool(client: unknown, pool: unknown): void {
  const runtime = getRuntime();
  if (!runtime?.config.tenant?.setting || !client || typeof client !== 'object') return;
  try {
    const database = databaseOf(client);
    if (database && database.pool?.deref() !== pool) database.pool = new WeakRef(pool as object);
  } catch (error) {
    runtime.onError(error);
  }
}
