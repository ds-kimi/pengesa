import { EventEmitter } from 'node:events';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { install } from '../src/index.ts';
import { ask, isFree, type Pool } from '../src/tenant/protection/ask/connection.ts';
import { lookLater } from '../src/tenant/protection/ask/look.ts';
import { isOwnQuery } from '../src/tenant/protection/ask/own.ts';
import { type Database, databaseOf, notePool } from '../src/tenant/protection/note/database.ts';

const FACTS = { role: 'app', superuser: false, bypass: false, tables: [] };
const ROW = { rows: [{ pengesa: JSON.stringify(FACTS) }] };

/** A pool with one client, which answers with what `answer` gives. */
function fakePool(answer: (client: EventEmitter) => unknown, status = 'I') {
  const client = Object.assign(new EventEmitter(), {
    host: `h${Math.random()}`,
    query: vi.fn(async (_config: object) => answer(client)),
    release: vi.fn(),
    getTransactionStatus: () => status,
  });
  const pool = { idleCount: 1, totalCount: 1, options: { max: 2 }, connect: async () => client };
  notePool(client, pool);
  return { client, pool: pool as unknown as Pool, database: databaseOf(client) as Database };
}

beforeAll(() => {
  const tenant = { setting: 'app.tenant_id' };
  install({ mode: 'monitor', tenant }, { log: false, onError: () => {} });
});

describe('the question pengesa asks a database', () => {
  it('goes out as its own query, and gives the connection back', async () => {
    const { client, pool } = fakePool(() => [{}, {}, ROW]);
    expect(await ask(pool, 'app.tenant_id')).toEqual(FACTS);
    expect(isOwnQuery(client.query.mock.calls[0]?.[0])).toBe(true);
    expect(client.release).toHaveBeenCalledWith(false);
    expect(client.listenerCount('error')).toBe(0);
  });

  it('is not asked inside a transaction the app left open', async () => {
    const { client, pool } = fakePool(() => ROW, 'T');
    expect(await ask(pool, 'app.tenant_id')).toBeUndefined();
    expect(client.query).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledWith(false);
  });

  it('hears a connection that breaks, and does not put it back', async () => {
    const lost = fakePool((client) => {
      client.emit('error', new Error('terminated'));
      throw new Error('terminated');
    });
    await expect(ask(lost.pool, 'app.tenant_id')).rejects.toThrow('terminated');
    expect(lost.client.release).toHaveBeenCalledWith(true);
    const refused = fakePool(() => {
      throw Object.assign(new Error('denied'), { code: '42501' });
    });
    await expect(ask(refused.pool, 'app.tenant_id')).rejects.toThrow('denied');
    expect(refused.client.release).toHaveBeenCalledWith(false);
  });

  it('takes a free connection, and opens one only when there never is one', () => {
    const { database } = fakePool(() => ROW);
    const free = (over: object) =>
      isFree({ options: { max: 2 }, totalCount: 1, ...over } as Pool, database);
    expect([free({ idleCount: 1 }), free({ idleCount: 1, waitingCount: 1 })]).toEqual([
      true,
      false,
    ]);
    expect([free({ idleCount: 1, ending: true }), free({ idleCount: 0 })]).toEqual([false, false]);
    database.missed = 5;
    expect([free({ idleCount: 0 }), free({ idleCount: 0, totalCount: 2 })]).toEqual([true, false]);
  });

  it('gives up after three failures', async () => {
    vi.useFakeTimers();
    const { client, database, pool } = fakePool(() => {
      throw Object.assign(new Error('denied'), { code: '42501' });
    });
    for (let i = 0; i < 6; i++) {
      lookLater(database);
      lookLater(database);
      await vi.advanceTimersByTimeAsync(61_000);
    }
    vi.useRealTimers();
    expect(client.query).toHaveBeenCalledTimes(3);
    expect(database.failure).toBe('42501');
    // pengesa does not keep a pool alive: without this line it may be collected on the way.
    expect(database.pool?.deref()).toBe(pool);
  });
});
