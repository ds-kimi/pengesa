import type { SecurityEvent } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { withPengesa } from '../src/edge.ts';

const ORIGIN = 'https://app.example';
// Probe rules are previews: block mode alone only flags them.
const BLOCK = {
  mode: 'block' as const,
  rules: { 'probe.dotenv': 'block' as const, 'probe.vcs': 'block' as const },
};

function capture(): {
  events: SecurityEvent[];
  sinks: [{ name: string; write(e: SecurityEvent): void }];
} {
  const events: SecurityEvent[] = [];
  return { events, sinks: [{ name: 'test', write: (event) => void events.push(event) }] };
}

describe('withPengesa on the Edge runtime', () => {
  it('answers a probe with a page in block mode, and does not call the handler', async () => {
    const { events, sinks } = capture();
    let called = 0;
    const proxy = withPengesa(() => ++called, BLOCK, { sinks });
    const res = (await proxy(new Request(`${ORIGIN}/.env`))) as Response;
    expect(res.status).toBe(403);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('403 Forbidden');
    expect(called).toBe(0);
    expect(events[0]).toMatchObject({ type: 'block' });
  });

  it('answers a rate limit with 429 and retry headers', async () => {
    const limits = { mode: 'block' as const, rateLimits: [{ id: 'a', limit: 1, window: '30s' }] };
    const proxy = withPengesa(undefined, limits, { sinks: [], clientIp: () => '192.0.2.4' });
    const ask = () => proxy(new Request(`${ORIGIN}/x`));
    await ask();
    const res = (await ask()) as Response;
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(res.headers.get('ratelimit-policy')).toBe('1;w=30');
  });

  it('answers JSON to an API client, without naming the rule', async () => {
    const proxy = withPengesa(undefined, BLOCK, { sinks: [] });
    const res = (await proxy(
      new Request(`${ORIGIN}/.git/config`, { headers: { accept: 'application/json' } }),
    )) as Response;
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'forbidden', code: 'PENGESA_BLOCKED' });
  });

  it('uses the answer the application chose', async () => {
    const proxy = withPengesa(undefined, BLOCK, {
      sinks: [],
      blockResponse: ({ ruleId }) => ({
        status: 404,
        contentType: 'text/plain',
        body: `no ${ruleId}`,
      }),
    });
    const res = (await proxy(new Request(`${ORIGIN}/.env`))) as Response;
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('no probe.dotenv');
  });

  it('keeps the default answer when the chosen one throws', async () => {
    const proxy = withPengesa(undefined, BLOCK, {
      sinks: [],
      blockResponse: () => {
        throw new Error('broken');
      },
    });
    expect(((await proxy(new Request(`${ORIGIN}/.env`))) as Response).status).toBe(403);
  });

  it('hands ordinary requests to the handler, with its other arguments', async () => {
    const proxy = withPengesa(
      (request: Request, event: { id: number }) =>
        new Response(`${new URL(request.url).pathname} ${event.id}`),
      { mode: 'block' },
      { sinks: [] },
    );
    const res = (await proxy(new Request(`${ORIGIN}/about`), { id: 7 })) as Response;
    expect(await res.text()).toBe('/about 7');
  });

  it('returns nothing without a handler, so Next goes on', async () => {
    const proxy = withPengesa(undefined, { mode: 'block' }, { sinks: [] });
    expect(await proxy(new Request(`${ORIGIN}/about`))).toBeUndefined();
  });

  it('reports and lets through in monitor mode', async () => {
    const { events, sinks } = capture();
    const proxy = withPengesa(() => 'next', {}, { sinks });
    expect(await proxy(new Request(`${ORIGIN}/.env`))).toBe('next');
    expect(events[0]).toMatchObject({ type: 'flag', mode: 'monitor' });
  });

  it('reads a JSON body without taking it from the handler', async () => {
    const { events, sinks } = capture();
    const proxy = withPengesa(
      async (request: Request) => (await request.json()) as unknown,
      {},
      { sinks },
    );
    const body = JSON.stringify({ q: "x' OR '1'='1" });
    const request = new Request(`${ORIGIN}/api/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    expect(await proxy(request)).toEqual({ q: "x' OR '1'='1" });
    expect(events[0]?.findings[0]).toMatchObject({ ruleId: 'sqli.request', source: 'body' });
  });

  it('leaves the CVE-2025-29927 rule out on a version that fixed it', async () => {
    const { events, sinks } = capture();
    const header = { 'x-middleware-subrequest': Array(5).fill('middleware').join(':') };
    const request = () => new Request(`${ORIGIN}/admin`, { headers: header });
    const rules = {
      'cve.2025-29927': 'block' as const,
      'protocol.internal-header': 'off' as const,
    };
    const fixed = withPengesa(
      undefined,
      { mode: 'block', rules },
      { sinks, versions: { next: '15.5.31' } },
    );
    expect(await fixed(request())).toBeUndefined();
    const vulnerable = withPengesa(
      undefined,
      { mode: 'block', rules },
      { sinks, versions: { next: '15.2.2' } },
    );
    expect(((await vulnerable(request())) as Response).status).toBe(403);
    expect(events.map((event) => event.findings[0]?.ruleId)).toEqual(['cve.2025-29927']);
  });

  it('still inspects a request whose body breaks, or whose `clientIp` throws', async () => {
    const errors: unknown[] = [];
    const onError = (error: unknown) => {
      errors.push(error);
      throw error;
    };
    const cut = new ReadableStream({ start: (c) => c.error(new Error('cut')) });
    const init = { method: 'POST', body: cut, duplex: 'half' } as RequestInit;
    const plain = withPengesa(undefined, BLOCK, { sinks: [], onError });
    expect(((await plain(new Request(`${ORIGIN}/.env`, init))) as Response).status).toBe(403);
    const clientIp = () => {
      throw new Error('no address');
    };
    const broken = withPengesa(undefined, BLOCK, { sinks: [], onError, clientIp });
    expect(((await broken(new Request(`${ORIGIN}/.env`))) as Response).status).toBe(403);
    expect(errors).toEqual([new Error('cut'), new Error('no address')]);
  });

  it('throws a configuration error when it is built, not on a request', () => {
    expect(() => withPengesa(undefined, { mode: 'nope' as never })).toThrow(/mode/);
  });
});

it('hands a request on at once when it is switched off, its body still on the way', async () => {
  const never = new ReadableStream({ pull: () => new Promise<never>(() => {}) });
  const init = { method: 'POST', body: never, duplex: 'half' };
  const proxy = withPengesa(() => 'handler', { mode: 'off' }, { sinks: [] });
  expect(await proxy(new Request('http://app.test/', init as RequestInit))).toBe('handler');
});
