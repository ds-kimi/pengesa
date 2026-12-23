import { defineDetector } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { capture, ORIGIN } from './support.ts';

// Probe rules are previews: block mode alone only flags them.
const BLOCK = { mode: 'block' as const, rules: { 'probe.dotenv': 'block' as const } };

describe('pengesa/fetch guard', () => {
  it('answers 403 to a blocked request and reports it', async () => {
    const { events, sinks } = capture();
    const guard = pengesa(BLOCK, { sinks });
    const res = await guard.check(new Request(`${ORIGIN}/.env`));
    expect(res?.status).toBe(403);
    expect(res?.headers.get('cache-control')).toBe('no-store');
    expect(events[0]).toMatchObject({ type: 'block' });
  });

  it('lets blockResponse choose its headers, in any case, as on Node', async () => {
    const headers = { 'Cache-Control': 'private', 'Content-Type': 'text/css' };
    const blockResponse = () => ({ status: 403, body: 'no', contentType: 'text/plain', headers });
    const guard = pengesa(BLOCK, { sinks: [], blockResponse });
    const answer = await guard.check(new Request(`${ORIGIN}/.env`));
    expect(answer?.headers.get('cache-control')).toBe('private');
    expect(answer?.headers.get('content-type')).toBe('text/css');
  });

  it.each([204, 205, 304])('answers a status that has no body: %i', async (status) => {
    const blockResponse = () => ({ status, body: 'no', contentType: 'text/plain' });
    const guard = pengesa(BLOCK, { sinks: [], blockResponse });
    const res = await guard.check(new Request(`${ORIGIN}/.env`));
    expect([res?.status, await res?.text()]).toEqual([status, '']);
  });

  it('lets a benign request through with nothing to report', async () => {
    const { events, sinks } = capture();
    const guard = pengesa(BLOCK, { sinks });
    expect(await guard.check(new Request(`${ORIGIN}/users?name=ann`))).toBeUndefined();
    expect(events).toEqual([]);
  });

  it('only reports in monitor mode', async () => {
    const { events, sinks } = capture();
    const guard = pengesa({}, { sinks });
    const decision = await guard.inspect(new Request(`${ORIGIN}/.env`));
    expect(decision.action).toBe('flag');
    expect(events[0]).toMatchObject({ type: 'flag' });
  });

  it('reads the body from a clone, so the handler still gets all of it', async () => {
    const guard = pengesa(BLOCK, { sinks: [] });
    const body = JSON.stringify({ q: "x' OR 1=1 --" });
    const request = new Request(`${ORIGIN}/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    const decision = await guard.inspect(request);
    expect(decision.findings.some((f) => f.source === 'body')).toBe(true);
    expect(await request.text()).toBe(body);
    expect(guard.read(request)?.body).toBeDefined();
  });

  it('still runs the other checks on a body it cannot read', async () => {
    const errors: unknown[] = [];
    const guard = pengesa(BLOCK, { sinks: [], onError: (e) => void errors.push(e) });
    const request = new Request(`${ORIGIN}/.env`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'x',
    });
    Object.defineProperty(request, 'clone', {
      value: () => {
        throw new Error('no clone');
      },
    });
    const decision = await guard.inspect(request);
    expect(decision).toMatchObject({ action: 'block', blockedBy: { ruleId: 'probe.dotenv' } });
    expect(errors).toHaveLength(1);
  });

  it("refuses count: 'failures' at start-up, since no response is seen here", () => {
    const config = {
      rateLimits: [{ id: 'login', limit: 5, window: '1m', count: 'failures' as const }],
    };
    expect(() => pengesa(config, { sinks: [] })).toThrow(
      /count "failures" needs to see the response status/,
    );
  });

  it('counts rate limits on the address the platform gives', async () => {
    const guard = pengesa(
      { mode: 'block', rateLimits: [{ id: 'api', limit: 2, window: '1m' }] },
      { sinks: [] },
    );
    const hit = (ip?: string) => guard.check(new Request(`${ORIGIN}/api`), ip);
    expect(await hit('203.0.113.7')).toBeUndefined();
    expect(await hit('203.0.113.7')).toBeUndefined();
    const refused = await hit('203.0.113.7');
    expect(refused?.status).toBe(429);
    expect(Number(refused?.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(refused?.headers.get('ratelimit-policy')).toBe('2;w=60');
    expect(refused?.headers.get('ratelimit')).toMatch(/^limit=2, remaining=0, reset=\d+$/);
    expect(await hit('203.0.113.8')).toBeUndefined();
    expect(await hit()).toBeUndefined();
  });

  it('walks forwarded headers past a socket address only under trustProxy', async () => {
    const config = {
      mode: 'block' as const,
      trustProxy: ['10.0.0.0/8'],
      rateLimits: [{ id: 'api', limit: 1, window: '1m' }],
    };
    const guard = pengesa(config, { sinks: [] });
    const hit = (client: string) =>
      guard.inspect(new Request(`${ORIGIN}/api`, { headers: { 'x-forwarded-for': client } }), {
        socketIp: '10.0.0.2',
      });
    expect((await hit('198.51.100.1')).ip).toBe('198.51.100.1');
    expect((await hit('198.51.100.2')).action).toBe('allow');
  });
});

it('runs the detectors of the application on the request', async () => {
  const { events, sinks } = capture();
  const trap = defineDetector({
    id: 'app.trap',
    on: 'request',
    routes: ['/old-admin'],
    why: 'nobody links there',
    check: () => ({ reason: 'the trap' }),
  });
  const guard = pengesa(
    { rules: { 'app.trap': 'block' }, mode: 'block' },
    { sinks, detectors: [trap] },
  );
  expect((await guard.check(new Request(`${ORIGIN}/old-admin`)))?.status).toBe(403);
  expect(await guard.check(new Request(`${ORIGIN}/admin`))).toBeUndefined();
  expect(events).toHaveLength(1);
});
