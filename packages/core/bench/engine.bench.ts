import { describe, expect, test } from 'vitest';
import { createEngine, normalizeRequest, type Rule, variants } from '../src/index.ts';

// A rule shaped like the real request-layer ones: walk every value and every
// decoded variant of it.
const probe: Rule = {
  id: 'bench.probe',
  level: 'stable',
  phase: 'request',
  description: 'looks for a marker in every decoded value',
  check: (req, ctx) => {
    for (const v of req.values) {
      if (ctx.variants(v.value).some((x) => x.includes('<script'))) return { reason: 'marker' };
    }
    return null;
  },
};

// Shaped like the probe rules, so a scan feeds the attack-wave tracker.
const scan: Rule = {
  id: 'probe.bench',
  level: 'preview',
  phase: 'request',
  description: 'matches a probe path',
  check: (req) => (req.path.endsWith('/.env') ? { reason: 'probe' } : null),
};

const engine = createEngine(
  { mode: 'block', rateLimits: [{ id: 'api', path: '/api/**', limit: 1_000_000, window: '1m' }] },
  { env: {}, rules: [probe, { ...probe, id: 'bench.body', phase: 'body' }, scan], sinks: [] },
);

const headers = {
  host: 'shop.test',
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 Safari/605.1.15',
  accept: 'text/html,application/xhtml+xml',
  'accept-language': 'en-GB,en;q=0.9',
  cookie: 'session=abc123; theme=dark; consent=1',
};

const normalGet = {
  method: 'GET',
  url: '/products/42?ref=home&sort=price',
  headers,
  socketIp: '203.0.113.7',
};
const jsonPost = {
  method: 'POST',
  url: '/api/orders',
  headers: { ...headers, 'content-type': 'application/json' },
  body: JSON.stringify({
    items: [
      { id: 1, qty: 2 },
      { id: 7, qty: 1 },
    ],
    note: 'Leave at the door',
    coupon: 'WINTER',
  }),
  socketIp: '203.0.113.7',
};
const encodedAttack = {
  ...normalGet,
  url: '/search?q=%253Cscript%253Ealert(1)%253C%252Fscript%253E',
};

// The budgets below are set against a laptop. A shared CI runner measures
// three to six times slower (docs/benchmarks.md), so CI holds them at three
// times their value: a change that doubles a cost still fails there.
let scanned = 0;
// A scan from many addresses at once: every request reaches the wave tracker.
const scanProbe = () => {
  scanned++;
  return {
    ...normalGet,
    url: `/site${scanned & 1023}/.env`,
    socketIp: `198.51.${(scanned >> 8) & 255}.${scanned & 255}`,
  };
};

const RUNNER = process.env.CI ? 3 : 1;

// D5: the request layer must stay under 0.5 ms p99 on a normal request.
const P99_BUDGET_MS = 0.5 * RUNNER;

describe('request layer', () => {
  test('normal GET stays within the p99 budget', async ({ bench }) => {
    const result = await bench.compare(
      bench('normal GET, full inspection', () => engine.inspect(normalGet)),
      bench('JSON POST, full inspection', () => engine.inspect(jsonPost)),
      bench('double-encoded attack, full inspection', () => engine.inspect(encodedAttack)),
      bench('probe scan, wave tracking', () => engine.inspect(scanProbe())),
    );
    expect(result.get('normal GET, full inspection').latency.p99).toBeLessThan(P99_BUDGET_MS);
    expect(result.get('probe scan, wave tracking').latency.p99).toBeLessThan(P99_BUDGET_MS);
  });

  test('building blocks', async ({ bench }) => {
    await bench.compare(
      bench('normalise only', () => {
        void normalizeRequest(normalGet).values;
      }),
      bench('variants of an encoded value', () => {
        variants('%253Cscript%253Ealert(1)%253C%252Fscript%253E');
      }),
    );
  });
});
