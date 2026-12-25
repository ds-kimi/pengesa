import { trackOf } from '../../setting/track.ts';
import type { Database } from '../note/database.ts';
import { catalogQuery, type Facts } from './catalog.ts';
import { ownQuery } from './own.ts';

interface Client {
  query(config: object): Promise<unknown>;
  release(destroy?: boolean): void;
  on(event: string, listener: () => void): unknown;
  removeListener(event: string, listener: () => void): unknown;
  getTransactionStatus?: () => unknown;
}

export interface Pool {
  connect(): Promise<Client>;
  idleCount?: number;
  totalCount?: number;
  waitingCount?: number;
  ending?: boolean;
  options?: { max?: number };
}

/** Tries without a free connection before the pool may open one more. */
const PATIENCE = 5;

const noop = () => {};

/** Free now: nobody waits for a connection because of pengesa. */
export function isFree(pool: Pool, { missed }: Database): boolean {
  if (pool.ending || pool.waitingCount) return false;
  if (pool.idleCount) return true;
  return missed >= PATIENCE && (pool.totalCount ?? 0) < (pool.options?.max ?? 0);
}

/** True when the application gave the connection back with a transaction still open. */
function isInside(client: Client, setting: string): boolean {
  const status = client.getTransactionStatus?.();
  if (typeof status === 'string') return status !== 'I';
  const { tx } = trackOf(client, setting).expected;
  return tx !== undefined && !tx.maybe;
}

/** Undefined when the connection was in a transaction of the application. */
export async function ask(pool: Pool, setting: string): Promise<Facts | undefined> {
  const client = await pool.connect();
  // A connection that breaks while it is out says so in an event, and one that nobody hears ends the process.
  client.on('error', noop);
  let broken = false;
  try {
    if (isInside(client, setting)) return undefined;
    const result = await client.query(ownQuery(catalogQuery(setting)));
    const last = (Array.isArray(result) ? result.at(-1) : result) as {
      rows: [{ pengesa: string }];
    };
    return JSON.parse(last.rows[0].pengesa) as Facts;
  } catch (error) {
    // Without an SQLSTATE nobody knows what the server still does on it.
    broken = !/^[0-9A-Z]{5}$/.test(String((error as { code?: unknown }).code));
    throw error;
  } finally {
    client.release(broken);
    client.removeListener('error', noop);
  }
}
