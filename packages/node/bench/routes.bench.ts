import { describe, expect, test } from 'vitest';
import type { RequestContext } from '../src/context/context.ts';
import { recordRoute } from '../src/runtime/routes/record.ts';

// What the routes inventory adds to each finished request: folding the
// path, reading query names and walking a small JSON body for key types.
const json = JSON.stringify({ name: 'a', email: 'b@c.d', items: [{ id: 1, qty: 2 }], note: 'x' });
const context = (body: string): RequestContext => ({
  head: {
    method: 'POST',
    url: '/orders/8f14e45fceea167a5a36dedd4bea2543?expand=items&page=2',
    headers: { host: 'shop.test', 'content-type': 'application/json' },
  },
  res: undefined,
  body: { chunks: [Buffer.from(body)], bytes: body.length, truncated: false },
  reached: new Set(['pg']),
});

const RUNNER = process.env.CI ? 3 : 1;
const REQUEST_BUDGET_MS = 0.01 * RUNNER;

describe('routes inventory', () => {
  test('recording a finished request stays a small share of a request', async ({ bench }) => {
    const result = await bench.compare(
      bench('GET, no body', () => recordRoute(context(''), 200)),
      bench('POST, small JSON body', () => recordRoute(context(json), 201)),
    );
    expect(result.get('GET, no body').latency.mean).toBeLessThan(REQUEST_BUDGET_MS);
    expect(result.get('POST, small JSON body').latency.mean).toBeLessThan(REQUEST_BUDGET_MS);
  });
});
