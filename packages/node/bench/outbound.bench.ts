import type { IncomingMessage } from 'node:http';
import { describe, expect, test } from 'vitest';
import { install } from '../src/index.ts';
import { createContext } from '../src/internal.ts';
import { checkAllowedHost } from '../src/sinks/outbound/allowed.ts';

// What `outbound.allow` adds to each connection the app opens: noting the
// host for doctor and matching it against the list. Paid per connection,
// not per request, since pooled clients reuse their sockets.
install(
  {
    mode: 'block',
    outbound: {
      allow: [
        ...Array.from({ length: 18 }, (_, i) => `service-${i}.internal:${5000 + i}`),
        '*.stripe.com',
        'api.example.com',
      ],
    },
  },
  { sinks: [], log: false, status: false, hooks: { dispatch: false } },
);

const request = {
  method: 'GET',
  url: '/checkout?id=42',
  headers: { host: 'shop.test' },
  rawHeaders: [],
  socket: { remoteAddress: '203.0.113.7' },
} as unknown as IncomingMessage;
const context = createContext(request);

const RUNNER = process.env.CI ? 3 : 1;
const CONNECT_BUDGET_MS = 0.002 * RUNNER;

describe('outbound.allow', () => {
  test('a listed host costs next to nothing per connection', async ({ bench }) => {
    const result = await bench.compare(
      bench('listed, last entry', () => checkAllowedHost(context, 'api.example.com', 443)),
      bench('listed, wildcard', () => checkAllowedHost(context, 'api.stripe.com', 443)),
    );
    expect(result.get('listed, last entry').latency.mean).toBeLessThan(CONNECT_BUDGET_MS);
    expect(result.get('listed, wildcard').latency.mean).toBeLessThan(CONNECT_BUDGET_MS);
  });
});
