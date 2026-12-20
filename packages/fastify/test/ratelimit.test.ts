import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { type Running, recorder, startApp, versions } from './support/app.ts';

// A rate-limit refusal is a 429 with retry headers, through the plugin.

const record = recorder();
const plugin = pengesa(
  { mode: 'block', rateLimits: [{ id: 'tight', limit: 1, window: '1m' }] },
  { log: false, sinks: record.sinks, onError: record.onError },
);

describe.each(Object.entries(versions))('%s, rate limit', (_name, make) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(make, plugin);
  });
  afterAll(() => app.close());

  it('answers 429 with Retry-After and RateLimit headers', async () => {
    await fetch(`${app.url}/missing`);
    const res = await fetch(`${app.url}/missing`);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(res.headers.get('ratelimit-policy')).toBe('1;w=60');
    expect(res.headers.get('ratelimit')).toMatch(/^limit=1, remaining=0, reset=\d+$/);
  });
});
