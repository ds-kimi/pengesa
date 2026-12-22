import type { IncomingMessage } from 'node:http';
import { neverFromClient, onlyQueries, ownedBy, trap } from '@pengesa/core';
import { describe, expect, test } from 'vitest';
import { detectSql } from '../src/detectors/calls/sql.ts';
import { install, runWithContext } from '../src/index.ts';
import { createContext, detectRequest } from '../src/internal.ts';

// What 20 detectors of the application cost, on a request with 200
// parameters and on a query. They look at the same request, so what one of
// them reads must be there for the next: read by each, it costs 20 times.

const QUERY = 'SELECT id, name FROM users WHERE name LIKE $1 AND team = $2 ORDER BY id DESC';
const detectors = Array.from({ length: 5 }, (_, i) => [
  neverFromClient({ id: `app.sent-${i}`, routes: ['/**'], fields: [`price${i}`] }),
  trap({ id: `app.trap-${i}`, paths: [`/old-admin-${i}`], fields: [`debug${i}`] }),
  ownedBy({ id: `app.owner-${i}`, table: `invoices_${i}`, column: 'owner_id' }),
  onlyQueries({ id: `app.queries-${i}`, routes: ['GET /search'], shapes: [QUERY] }),
]).flat();
const runtime = install(
  { mode: 'block' },
  { sinks: [], log: false, status: false, hooks: { dispatch: false }, detectors },
);

const params = Array.from({ length: 200 }, (_, i) => `field${i}=value%20${i}`).join('&');
const request = {
  method: 'GET',
  url: `/search?${params}`,
  headers: { host: 'shop.test', 'user-agent': 'Mozilla/5.0 Chrome/140.0' },
  rawHeaders: [],
  socket: { remoteAddress: '203.0.113.7' },
} as unknown as IncomingMessage;

const RUNNER = process.env.CI ? 3 : 1;
const REQUEST_BUDGET_MS = 1 * RUNNER;
const QUERY_BUDGET_MS = 0.1 * RUNNER;

describe('detectors of the application', () => {
  test('20 of them read a request once', async ({ bench }) => {
    const context = createContext(request);
    // Another list each time: the same one again is the same call.
    const query = () => detectSql(QUERY, 'pg', { dialect: 'postgres' }, ['a%', 7]);
    const result = await bench.compare(
      bench('request with 200 parameters', () => detectRequest(runtime, createContext(request))),
      bench('query', () => runWithContext(context, query)),
    );
    const mean = (name: string) => result.get(name).latency.mean;
    expect(mean('request with 200 parameters')).toBeLessThan(REQUEST_BUDGET_MS);
    expect(mean('query')).toBeLessThan(QUERY_BUDGET_MS);
  });
});
