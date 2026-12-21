import { describe, expect, test } from 'vitest';
import { buildCandidates, detectSqlInjection, queryShape } from '../src/index.ts';

// Cost of the sink check for one query, and of preparing a request for it.
// The numbers quoted in docs/benchmarks.md come from this file.

const value = (source: 'query' | 'header' | 'cookie' | 'body', key: string, text: string) => ({
  source,
  key,
  value: text,
});

const typical = [
  value('query', 'q', "O'Brien"),
  value('query', 'sort', '-createdAt'),
  value('query', 'page', '2'),
  value('header', 'user-agent', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Safari/605.1.15'),
  value('header', 'accept-language', 'en-GB,en;q=0.9'),
  value('header', 'referer', 'https://shop.test/products?ref=home'),
  value('cookie', 'session', 'c2Vzc2lvbi1pZC0xMjM0NTY3ODkw'),
  value('cookie', 'theme', 'dark'),
];
const large = Array.from({ length: 200 }, (_, i) =>
  value('body', `items.${i}.note`, `Leave parcel ${i} at the door, it's fine`),
);

const PARAMETERISED =
  'SELECT "id", "name", "email", "created_at" FROM "users" WHERE "name" ILIKE $1 AND "team_id" = $2 ORDER BY "created_at" DESC LIMIT $3 OFFSET $4';
const QUOTED = `SELECT id, name FROM users WHERE name = 'O''Brien' ORDER BY created_at DESC LIMIT 20`;
const INJECTED = `SELECT id, name FROM users WHERE name = '' OR 1=1 --' LIMIT 20`;
const LONG_QUERY = `SELECT ${Array.from({ length: 120 }, (_, i) => `"t"."column_${i}"`).join(', ')} FROM "t" WHERE "t"."id" = $1`;

// The budgets below are set against a laptop. A shared CI runner measures
// three to six times slower (docs/benchmarks.md), so CI holds them at three
// times their value: a change that doubles a cost still fails there.
const RUNNER = process.env.CI ? 3 : 1;

// A query that carries nothing from the request is the common case and has
// to cost next to nothing: an ORM sends dozens of them per page.
const PARAMETERISED_BUDGET_MS = 0.05 * RUNNER;

describe('sink layer, one query', () => {
  const few = buildCandidates(typical);
  const many = buildCandidates(large);
  const attack = buildCandidates([...typical, value('query', 'name', "' OR 1=1 --")]);

  test('a parameterised query stays within the budget', async ({ bench }) => {
    const result = await bench.compare(
      bench('parameterised query, typical request', () => {
        detectSqlInjection(PARAMETERISED, few);
      }),
      bench('value quoted correctly in the text', () => {
        detectSqlInjection(QUOTED, few);
      }),
      bench('injection found', () => {
        detectSqlInjection(INJECTED, attack);
      }),
      bench('2 kB query, request with 200 body fields', () => {
        detectSqlInjection(LONG_QUERY, many);
      }),
    );
    const p99 = result.get('parameterised query, typical request').latency.p99;
    expect(p99).toBeLessThan(PARAMETERISED_BUDGET_MS);
  });
});

describe('sink layer, once per request', () => {
  test('building the candidates', async ({ bench }) => {
    await bench.compare(
      bench('typical request (8 values)', () => {
        buildCandidates(typical);
      }),
      bench('request with 200 body fields', () => {
        buildCandidates(large);
      }),
    );
  });
});

// Only an app whose detectors look at the query pays for this.
describe('query shape', () => {
  test('of one query', async ({ bench }) => {
    await bench.compare(
      bench('parameterised query', () => {
        queryShape(PARAMETERISED);
      }),
      bench('2 kB query', () => {
        queryShape(LONG_QUERY);
      }),
    );
  });
});
