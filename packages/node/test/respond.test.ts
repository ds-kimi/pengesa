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
    { mode: 'block' },
    { '/ok': (_req, res) => void res.end('ok') },
    {
      rules: [refuseBad],
      blockResponse: (request) =>
        request.headers.get('x-custom')
          ? { status: 451, contentType: 'text/plain', body: `custom ${request.ruleId}` }
          : undefined,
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

  it('leaves other requests alone', async () => {
    expect(await (await app.get('/ok')).text()).toBe('ok');
  });
});
