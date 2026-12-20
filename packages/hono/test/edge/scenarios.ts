import type { SecurityEvent } from '@pengesa/core';
import { Hono } from 'hono';
import { pengesa, pengesaErrors, safeFetch } from '../../src/edge/index.ts';

// One app on the Edge entry, driven in-process with `app.request`, so the
// same code runs unchanged on Node, workerd, Bun and Deno. Each runtime
// prints what `run()` returns and the test compares it with `EXPECTED`.

const CONFIG = {
  mode: 'block' as const,
  rules: { 'probe.dotenv': 'block' as const, 'ssrf.sink': 'block' as const },
  rateLimits: [{ id: 'burst', path: '/limited', limit: 2, window: '1m' }],
};

function createApp(events: SecurityEvent[], remote: string[]) {
  const sinks = [{ name: 'memory', write: (event: SecurityEvent) => void events.push(event) }];
  const app = new Hono();
  // The address a platform would give; the test cannot open a socket on every runtime.
  app.use(
    pengesa(CONFIG, { sinks, clientIp: (c) => c.req.raw.headers.get('x-test-ip') ?? undefined }),
  );
  app.onError(pengesaErrors());
  app.get('/', (c) => c.text('home'));
  app.post('/echo', async (c) => c.text(await c.req.text()));
  app.get('/limited', (c) => c.text('ok'));
  app.get('/preview', async (c) => {
    const fetcher = async (input: string | URL | Request) => {
      remote.push(String(input));
      return new Response('remote');
    };
    return c.text(await (await safeFetch(c, fetcher)(c.req.query('url') ?? '')).text());
  });
  return app;
}

const at = (path: string, init?: RequestInit) => new Request(`http://app.test${path}`, init);

/** Drives the app and returns what each step answered. */
export async function run(): Promise<Record<string, unknown>> {
  const events: SecurityEvent[] = [];
  const remote: string[] = [];
  const app = createApp(events, remote);
  const status = async (request: Request) => (await app.request(request)).status;
  const limited = () => status(at('/limited', { headers: { 'x-test-ip': '203.0.113.9' } }));
  const echo = await app.request(
    at('/echo', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'a=1&b=2' }),
  );
  return {
    home: await status(at('/')),
    probe: await status(at('/.env')),
    echo: await echo.text(),
    limits: [await limited(), await limited(), await limited()],
    publicFetch: await status(at(`/preview?url=${encodeURIComponent('https://example.org/')}`)),
    metadata: await status(at(`/preview?url=${encodeURIComponent('http://169.254.169.254/')}`)),
    remote,
    rules: events.flatMap((event) => event.findings.map((f) => `${event.type}:${f.ruleId}`)),
  };
}

export const EXPECTED: Record<string, unknown> = {
  home: 200,
  probe: 403,
  echo: 'a=1&b=2',
  limits: [200, 200, 429],
  publicFetch: 200,
  metadata: 403,
  remote: ['https://example.org/'],
  rules: ['block:probe.dotenv', 'block:ratelimit', 'flag:ssrf.request', 'block:ssrf.sink'],
};
