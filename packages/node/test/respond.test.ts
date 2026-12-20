import type { Rule } from '@pengesa/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, type TestApp } from './support/app.ts';

// How a request blocked at dispatch is answered: by default JSON for API
// clients and a short page for browsers, or what `blockResponse` chose.

const refuseBad: Rule = {
  id: 'test.bad',
  level: 'stable',
  phase: 'request',
  description: 'refuses /bad and /api/bad',
  check: (request) => (request.path.endsWith('/bad') ? { reason: 'bad path' } : undefined),
};

let app: TestApp;

beforeAll(async () => {
  app = await startApp(
    { mode: 'block', rateLimits: [{ id: 'tight', path: '/limited', limit: 1, window: '1m' }] },
    { '/ok': (_req, res) => void res.end('ok'), '/limited': (_req, res) => void res.end('ok') },
    {
      rules: [refuseBad],
      blockResponse: (request) => {
        if (request.headers.get('x-echo'))
          return {
            status: request.status ?? 0,
            contentType: 'text/plain',
            body: `${request.status} ${request.responseHeaders?.['retry-after']}`,
          };
        return request.headers.get('x-custom')
          ? { status: 451, contentType: 'text/plain', body: `custom ${request.ruleId}` }
          : undefined;
      },
    },
  );
});

afterAll(() => app?.server.close());

describe('answer to a blocked request', () => {
  it('is a page for a browser', async () => {
    const res = await fetch(`${app.server.url}/bad`, { headers: { accept: 'text/html,*/*' } });
    expect(res.status).toBe(403);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toContain('<h1>403 Forbidden</h1>');
  });

  it('is JSON under /api and for a client that asks for JSON', async () => {
    for (const [path, accept] of [
      ['/api/bad', '*/*'],
      ['/bad', 'application/json'],
    ]) {
      const res = await fetch(`${app.server.url}${path}`, { headers: { accept } });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'forbidden', code: 'PENGESA_BLOCKED' });
    }
  });

  it('is what blockResponse chose, when it chose one', async () => {
    const res = await fetch(`${app.server.url}/bad`, { headers: { 'x-custom': '1' } });
    expect(res.status).toBe(451);
    expect(await res.text()).toBe('custom test.bad');
  });

  it('is 429 with retry headers on a rate limit', async () => {
    const url = `${app.server.url}/limited`;
    expect((await fetch(url)).status).toBe(200);
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(res.headers.get('ratelimit-policy')).toBe('1;w=60');
    expect(res.headers.get('ratelimit')).toMatch(/^limit=1, remaining=0, reset=\d+$/);
    expect(await res.json()).toEqual({ error: 'too many requests', code: 'PENGESA_BLOCKED' });
    const page = await fetch(url, { headers: { accept: 'text/html' } });
    expect(await page.text()).toContain('429 Too Many Requests');
  });

  it('hands blockResponse the status and headers it would have used', async () => {
    const res = await fetch(`${app.server.url}/limited`, { headers: { 'x-echo': '1' } });
    expect(res.status).toBe(429);
    expect(await res.text()).toMatch(/^429 \d+$/);
    const other = await fetch(`${app.server.url}/bad`, { headers: { 'x-echo': '1' } });
    expect(await other.text()).toBe('403 undefined');
  });

  it('leaves other requests alone', async () => {
    expect(await (await app.get('/ok')).text()).toBe('ok');
  });
});
