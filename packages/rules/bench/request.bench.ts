import { createEngine, normalizeRequest } from '@pengesa/core';
import { describe, expect, test } from 'vitest';
import { defaultRules } from '../src/index.ts';

// The request layer as it ships: every rule of the default pack, a rate
// limit, an allow list, a restricted path and both user-agent groups, on the requests an application mostly gets.
// The numbers quoted in docs/benchmarks.md come from this file.

const engine = createEngine(
  {
    mode: 'block',
    rateLimits: [{ id: 'api', path: '/api/**', limit: 1_000_000_000, window: '1m' }],
    allow: [{ path: '/health' }],
    restrict: [{ path: '/admin/**', ips: ['10.0.0.0/8'] }],
    deny: { userAgents: ['group:ai-crawlers', 'group:seo-crawlers'] },
  },
  { env: {}, rules: [...defaultRules], sinks: [] },
);

const headers = {
  host: 'shop.test',
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-GB,en;q=0.9',
  'accept-encoding': 'gzip, deflate, br, zstd',
  referer: 'https://shop.test/products?ref=home',
  cookie: 'session=c2Vzc2lvbi1pZC0xMjM0NTY3ODkw; theme=dark; consent=1',
};
const socketIp = '203.0.113.7';

const get = { method: 'GET', url: '/products/42?ref=home&sort=price&page=2', headers, socketIp };
const json = {
  method: 'POST',
  url: '/api/orders',
  headers: { ...headers, 'content-type': 'application/json', origin: 'https://shop.test' },
  body: JSON.stringify({
    items: Array.from({ length: 8 }, (_, id) => ({ id, qty: 1 + (id % 3), note: 'gift wrap' })),
    address: { name: "Ada O'Brien", street: '12 Analytical Row', city: 'London', zip: 'N1 9GU' },
    note: 'Leave at the door; ring twice -- thanks!',
    coupon: 'WINTER',
  }),
  socketIp,
};
const form = {
  method: 'POST',
  url: '/contact',
  headers: {
    ...headers,
    'content-type': 'application/x-www-form-urlencoded',
    origin: 'https://shop.test',
  },
  body: new URLSearchParams({
    name: "Ada O'Brien",
    email: 'ada@example.com',
    message:
      'Hello, is the lamp <b>really</b> 50% off? See https://shop.test/p/42. Thanks & regards',
  }).toString(),
  socketIp,
};
const large = {
  ...json,
  body: JSON.stringify({
    rows: Array.from({ length: 200 }, (_, i) => ({ id: i, note: `Leave parcel ${i} at the door` })),
  }),
};
// What a sink makes of an upload: a file is cut out, not read.
const upload = {
  ...get,
  method: 'POST',
  headers: { ...headers, 'content-type': 'multipart/form-data; boundary=b' },
  body: Buffer.concat([
    Buffer.from('--b\r\nContent-Disposition: form-data; name="f"; filename="a.png"\r\n\r\n'),
    Buffer.alloc(900_000, '\xff\x80x', 'latin1'),
    Buffer.from('\r\n--b--\r\n'),
  ]),
};
const attack = {
  ...get,
  url: '/search?q=%2527%2520OR%25201%253D1%2520--%2520&file=..%2F..%2Fetc%2Fpasswd',
};

// The budgets below are set against a laptop. A shared CI runner measures
// three to six times slower (docs/benchmarks.md), so CI holds them at three
// times their value: a change that doubles a cost still fails there.
const RUNNER = process.env.CI ? 3 : 1;

// D5: the request layer stays under 0.5 ms at p99 on a normal request.
const P99_BUDGET_MS = 0.5 * RUNNER;
// A body of 200 fields is the size past which the budget is not promised.
const LARGE_P99_BUDGET_MS = 5 * RUNNER;
// One slow step over the bytes (25 ms in a draft) would hold every other request.
const UPLOAD_BUDGET_MS = 10 * RUNNER;

describe('request layer, default rules', () => {
  test('ordinary requests stay within the p99 budget', async ({ bench }) => {
    const result = await bench.compare(
      bench('GET with a query, a cookie and a referer', () => engine.inspect(get)),
      bench('JSON POST, 30 fields', () => engine.inspect(json)),
      bench('form POST, 3 fields', () => engine.inspect(form)),
      bench('JSON POST, 600 fields', () => engine.inspect(large)),
      bench('GET carrying two attacks, encoded twice', () => engine.inspect(attack)),
    );
    for (const name of [
      'GET with a query, a cookie and a referer',
      'JSON POST, 30 fields',
      'form POST, 3 fields',
    ])
      expect(result.get(name).latency.p99, name).toBeLessThan(P99_BUDGET_MS);
    expect(result.get('JSON POST, 600 fields').latency.p99).toBeLessThan(LARGE_P99_BUDGET_MS);
  });

  test('a 900 kB upload does not hold the event loop', async ({ bench }) => {
    const result = await bench('upload', () => void normalizeRequest(upload).values).run();
    expect(result.latency.p50).toBeLessThan(UPLOAD_BUDGET_MS);
  });
});
