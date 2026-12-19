import { rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { SecurityEvent } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hookReport, install } from '../src/index.ts';
import { type FakePool, fakeApp } from './support/fake-pg.ts';
import { type Handler, readBody, startServer, type TestServer } from './support/server.ts';

// Bypass attempts against the Node layer: losing the request context,
// hiding the value from the capture, and loading the package twice. A test
// named "documented limit" pins behaviour that docs/limits.md describes.

const app = fakeApp();
const events: SecurityEvent[] = [];
let server: TestServer;
let pool: FakePool;

const unsafe = (name: string) => `SELECT * FROM users WHERE name = '${name}'`;
const ATTACK = "x' OR '1'='1";
const sent = () => app.pg.Client.sent;
const param = (req: { url?: string | undefined }) =>
  new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const run = (name: string) => pool.query(unsafe(name)).catch(() => undefined);

let batch: string[] = [];
const startupQueue: string[] = [];
let poller: NodeJS.Timeout;

const routes: Record<string, Handler> = {
  '/timeout': (req, res) => {
    setTimeout(() => void run(param(req)).then(() => res.end('done')), 5);
  },
  '/immediate': (req, res) => {
    setImmediate(() => void run(param(req)).then(() => res.end('done')));
  },
  '/tick': (req, res) => {
    process.nextTick(() => queueMicrotask(() => void run(param(req)).then(() => res.end('done'))));
  },
  '/after-response': (req, res) => {
    res.end('done');
    setTimeout(() => void run(param(req)), 10);
  },
  '/batch': (req, res) => {
    if (batch.push(param(req)) === 1) {
      setTimeout(() => {
        const names = batch.map((name) => `'${name}'`).join(', ');
        batch = [];
        void pool.query(`SELECT * FROM users WHERE name IN (${names})`).catch(() => undefined);
      }, 30);
    }
    res.end('queued');
  },
  '/job': (req, res) => {
    startupQueue.push(param(req));
    res.end('queued');
  },
  '/body': async (req, res) => {
    const { name } = JSON.parse(await readBody(req)) as { name: string };
    await run(name);
    res.end('done');
  },
  '/gzip': async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const { gunzipSync } = await import('node:zlib');
    const { name } = JSON.parse(gunzipSync(Buffer.concat(chunks)).toString()) as { name: string };
    await run(name);
    res.end('done');
  },
  '/header': async (req, res) => {
    await run(String(req.headers['user-agent']));
    res.end('done');
  },
  '/cookie': async (req, res) => {
    await run(decodeURIComponent(String(req.headers.cookie).split('=')[1] ?? ''));
    res.end('done');
  },
};

beforeAll(async () => {
  install(
    { mode: 'block', rules: { 'sqli.sink': 'block', 'input.untracked': 'block' } },
    {
      root: app.root,
      log: false,
      sinks: [{ name: 'test', write: (event) => void events.push(event) }],
      onError: () => {},
    },
  );
  pool = new app.pg.Pool();
  // A worker loop that exists before any request, as a job queue has.
  poller = setInterval(() => {
    const name = startupQueue.shift();
    if (name !== undefined) void run(name);
  }, 10);
  server = await startServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0] as string;
    const route = routes[path] ?? (path.startsWith('/users/') ? routes['/path'] : undefined);
    if (route) return route(req, res);
    res.statusCode = 404;
    res.end();
  });
});

routes['/path'] = async (req, res) => {
  await run(decodeURIComponent((req.url ?? '').split('/')[2] ?? ''));
  res.end('done');
};

afterAll(async () => {
  clearInterval(poller);
  await server.close();
  rmSync(app.root, { recursive: true, force: true });
});

beforeEach(() => {
  events.length = 0;
  sent().length = 0;
});

const q = encodeURIComponent(ATTACK);
const post = (path: string, body: string | Uint8Array, headers: Record<string, string> = {}) =>
  fetch(`${server.url}${path}`, { method: 'POST', body, headers });

describe('bypass attempts: losing the request context', () => {
  for (const path of ['/timeout', '/immediate', '/tick']) {
    it(`catches a query deferred with ${path.slice(1)}`, async () => {
      await fetch(`${server.url}${path}?name=${q}`);
      expect(sent()).toEqual([]);
      expect(events).toHaveLength(1);
    });
  }

  it('catches a query that runs after the response was sent', async () => {
    await fetch(`${server.url}/after-response?name=${q}`);
    await settle();
    expect(sent()).toEqual([]);
    expect(events).toHaveLength(1);
  });

  it('catches a batch started by the attacking request', async () => {
    await fetch(`${server.url}/batch?name=${q}`);
    await settle();
    expect(sent()).toEqual([]);
  });

  it('documented limit: a batch started by another request carries the value', async () => {
    await fetch(`${server.url}/batch?name=ada`);
    await fetch(`${server.url}/batch?name=${q}`);
    await settle();
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toContain(ATTACK);
  });

  it('documented limit: a job queue runs the query with no context, and it is counted', async () => {
    const before = hookReport().callsWithoutContext;
    await fetch(`${server.url}/job?name=${q}`);
    await settle();
    expect(sent()).toHaveLength(1);
    expect(hookReport().callsWithoutContext).toBeGreaterThan(before);
  });
});

describe('bypass attempts: hiding the value from the capture', () => {
  const json = (name: string, pad = '') => JSON.stringify({ pad, name });
  const type = { 'content-type': 'application/json' };

  it('catches a value in a JSON body', async () => {
    await post('/body', json(ATTACK), type);
    expect(sent()).toEqual([]);
  });

  it('catches a body sent in one-byte chunks', async () => {
    const bytes = new TextEncoder().encode(json(ATTACK));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    const init = { method: 'POST', body: stream, headers: type, duplex: 'half' } as RequestInit;
    await fetch(`${server.url}/body`, init);
    expect(sent()).toEqual([]);
  });

  it('catches a JSON body sent with another content type', async () => {
    await post('/body', json(ATTACK), { 'content-type': 'text/plain' });
    expect(sent()).toEqual([]);
  });

  it('catches a JSON body with an odd content type spelling', async () => {
    await post('/body', json(ATTACK), { 'content-type': 'APPLICATION/JSON ; Charset="UTF-8"' });
    expect(sent()).toEqual([]);
  });

  it('catches a gzip-compressed body the application inflates', async () => {
    const headers = { ...type, 'content-encoding': 'gzip' };
    await post('/gzip', gzipSync(json(ATTACK)), headers);
    expect(sent()).toEqual([]);
  });

  it('stops a query when a small compressed body inflates past what is tracked', async () => {
    const headers = { ...type, 'content-encoding': 'gzip' };
    await post('/gzip', gzipSync(json(ATTACK, 'A'.repeat(1024 * 1024 + 10))), headers);
    expect(sent()).toEqual([]);
    expect(events[0]?.findings[0]?.ruleId).toBe('input.untracked');
  });

  it('stops a query when the body names an encoding that cannot be undone', async () => {
    const headers = { ...type, 'content-encoding': 'gzip, identity' };
    await post('/gzip', gzipSync(json(ATTACK)), headers);
    expect(sent()).toEqual([]);
    expect(events[0]?.findings[0]?.ruleId).toBe('input.untracked');
  });

  it('catches a value in a header, a cookie and a path segment', async () => {
    await fetch(`${server.url}/header`, { headers: { 'user-agent': ATTACK } });
    await fetch(`${server.url}/cookie`, { headers: { cookie: `session=${q}` } });
    await fetch(`${server.url}/users/${q}`);
    expect(sent()).toEqual([]);
    expect(events).toHaveLength(3);
  });

  // The two below cannot be matched: the value is past what is tracked. The
  // request is reported as `input.untracked`, which this file sets to block.
  it('stops a query when the value was sent after a thousand other parameters', async () => {
    const padding = Array.from({ length: 1_500 }, (_, i) => `p${i}=v${i}`).join('&');
    await fetch(`${server.url}/timeout?${padding}&name=${q}`);
    expect(sent()).toEqual([]);
    expect(events[0]?.findings[0]?.ruleId).toBe('input.untracked');
  });

  it('stops a query when the value is behind a megabyte of padding in the body', async () => {
    await post('/body', json(ATTACK, 'A'.repeat(1024 * 1024 + 10)), type);
    expect(sent()).toEqual([]);
    expect(events[0]?.findings[0]?.ruleId).toBe('input.untracked');
  });
});

describe('bypass attempts: two copies of the package', () => {
  it('a guard from a second copy sees the request of the first', async () => {
    vi.resetModules();
    const second = await import('../src/index.ts');
    const guarded = second.guard(new app.pg.Pool());
    routes['/second'] = async (req, res) => {
      await guarded.query(unsafe(param(req))).catch(() => undefined);
      res.end('done');
    };
    await fetch(`${server.url}/second?name=${q}`);
    expect(sent()).toEqual([]);
    expect(events).toHaveLength(1);
  });
});
