import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hookReport, isBlockedError } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

// Stands for a service inside the network: anything that reaches it because
// a request said so is the attack.
const seen: string[] = [];
let connections = 0;
const internal = http.createServer((req, res) => {
  seen.push(req.url ?? '');
  res.end('INTERNAL');
});
internal.on('connection', () => connections++);
const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
let internalUrl: string;
let port: number;
let app: TestApp;

function httpGet(options: string | http.RequestOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = http.get(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve(body));
    });
    req.on('error', reject);
  });
}

/** A resolver that answers a public-looking name with the loopback address. */
const toLoopback = ((
  _host: string,
  options: { all?: boolean },
  callback: (...a: unknown[]) => void,
) => {
  if (options.all) callback(null, [{ address: '127.0.0.1', family: 4 }]);
  else callback(null, '127.0.0.1', 4);
}) as unknown as NonNullable<http.RequestOptions['lookup']>;

const text =
  (run: (value: string) => Promise<string>): Handler =>
  async (req, res) => {
    const out = await run(param(req.url, 'v'));
    res.end(out);
  };

const routes: Record<string, Handler> = {
  '/fetch': text(async (v) => (await fetch(v)).text()),
  '/http': text((v) => httpGet(v)),
  '/agent': text((v) => httpGet({ ...urlOptions(v), agent })),
  '/own': text(async (v) => (await fetch(`${internalUrl}/item/${encodeURIComponent(v)}`)).text()),
  '/port': text((v) => httpGet({ host: v, port, path: '/v6' })),
  '/rebind': text((v) => httpGet({ host: v, port, path: '/rebound', lookup: toLoopback })),
  '/own-name': text(() =>
    httpGet({ host: 'service.example', port, path: '/own', lookup: toLoopback }),
  ),
  '/ping': (_req, res) => void res.end('pong'),
  '/self': async (req, res) => {
    const out = await (await fetch(`http://${req.headers.host}/ping`)).text();
    res.end(out);
  },
  '/caught': text(async (v) => {
    const outcome = await fetch(v).catch((error: unknown) => error);
    return `blocked=${isBlockedError(outcome)}`;
  }),
};

function urlOptions(url: string): http.RequestOptions {
  const { hostname, port: p, pathname } = new URL(url);
  return { host: hostname, port: p, path: pathname };
}

beforeAll(async () => {
  await new Promise<void>((resolve) => internal.listen(0, '127.0.0.1', resolve));
  port = (internal.address() as AddressInfo).port;
  internalUrl = `http://127.0.0.1:${port}`;
  app = await startApp({ mode: 'block', rules: { 'ssrf.sink': 'block' } }, routes);
  // The application's own traffic, before any request: it leaves an open
  // socket to the internal service in each client's pool.
  await httpGet({ ...urlOptions(`${internalUrl}/warm`), agent });
  await (await fetch(`${internalUrl}/warm`)).text();
});
afterAll(async () => {
  agent.destroy();
  await app.server.close();
  internal.closeAllConnections();
  await new Promise((resolve) => internal.close(resolve));
});
beforeEach(() => {
  app.events.length = 0;
  seen.length = 0;
});

const get = (route: string, value: string) => app.get(`${route}?v=${encodeURIComponent(value)}`);

describe('outbound: a request names an internal host', () => {
  it.each(['/fetch', '/http'])('blocks %s before anything is sent', async (route) => {
    const res = await get(route, `${internalUrl}/admin`);
    expect(res.status).toBe(403);
    expect(seen).toEqual([]);
    expect(app.events).toHaveLength(1);
    expect(JSON.stringify(app.events[0])).toContain('ssrf.sink');
  });

  it.each([
    `http://localhost:PORT/admin`,
    `http://2130706433:PORT/admin`,
    `http://0x7f.1:PORT/admin`,
    `http://[::ffff:127.0.0.1]:PORT/admin`,
  ])('blocks the spelling %s', async (url) => {
    const res = await get('/fetch', url.replace('PORT', String(port)));
    expect(res.status).toBe(403);
    expect(seen).toEqual([]);
  });

  it.each(['::1', '::ffff:127.0.0.1'])(
    'blocks the bare address %s given as a host',
    async (host) => {
      const res = await get('/port', host);
      expect(res.status).toBe(403);
      expect(seen).toEqual([]);
    },
  );

  it('blocks a request on a socket that is already open (node:http agent)', async () => {
    const before = connections;
    const res = await get('/agent', `${internalUrl}/admin`);
    expect(res.status).toBe(403);
    expect(seen).toEqual([]);
    expect(connections).toBe(before);
  });

  it('blocks a request on a socket that is already open (fetch pool)', async () => {
    const before = connections;
    const res = await get('/fetch', `${internalUrl}/admin`);
    expect(res.status).toBe(403);
    expect(seen).toEqual([]);
    expect(connections).toBe(before);
  });

  it('blocks a public-looking name that resolves to a private address', async () => {
    const res = await get('/rebind', 'rebind.example');
    expect(res.status).toBe(403);
    expect(seen).toEqual([]);
    expect(JSON.stringify(app.events[0])).toContain('loopback');
  });

  it('gives fetch an error the application can recognise', async () => {
    const res = await get('/caught', `${internalUrl}/admin`);
    expect(res.status).toBe(403);
    expect(seen).toEqual([]);
  });
});

describe('outbound: the application calls its own services', () => {
  it('lets a call through when the request only fills in the path', async () => {
    const res = await get('/own', 'report 7');
    expect(await res.text()).toBe('INTERNAL');
    expect(seen).toEqual(['/item/report%207']);
    expect(app.events).toEqual([]);
  });

  it('lets a name through when the request did not choose it', async () => {
    const res = await get('/own-name', 'anything');
    expect(await res.text()).toBe('INTERNAL');
    expect(app.events).toEqual([]);
  });

  it('still works after a block on the same socket pool', async () => {
    await get('/agent', `${internalUrl}/admin`);
    expect(await httpGet({ ...urlOptions(`${internalUrl}/later`), agent })).toBe('INTERNAL');
    expect(await (await fetch(`${internalUrl}/later`)).text()).toBe('INTERNAL');
  });
});

describe('outbound: the Host header of the request', () => {
  it('lets the application call itself', async () => {
    const res = await app.get('/self');
    expect(await res.text()).toBe('pong');
    expect(app.events).toEqual([]);
  });

  it('lets it call itself when the browser also sent Origin and Referer', async () => {
    const { hostname, port: appPort, host } = new URL(app.server.url);
    const headers = { origin: `http://${host}`, referer: `http://${host}/page` };
    expect(await httpGet({ host: hostname, port: appPort, path: '/self', headers })).toBe('pong');
    expect(app.events).toEqual([]);
  });

  it('blocks a URL in the query that points back at the application', async () => {
    const res = await get('/fetch', `${app.server.url}/ping`);
    expect(res.status).toBe(403);
  });

  it('does not take the client address a proxy wrote for a target', async () => {
    const { hostname, port: appPort } = new URL(app.server.url);
    const headers = { 'x-forwarded-for': '127.0.0.1', 'x-real-ip': '127.0.0.1' };
    const path = '/own?v=7';
    expect(await httpGet({ host: hostname, port: appPort, path, headers })).toBe('INTERNAL');
    expect(app.events).toEqual([]);
  });

  it('blocks a forged Host that points at another service', async () => {
    const { hostname, port: appPort } = new URL(app.server.url);
    const forged = {
      host: hostname,
      port: appPort,
      path: '/self',
      headers: { host: `127.0.0.1:${port}` },
    };
    expect(await httpGet(forged)).toContain('<h1>403 Forbidden</h1>');
    expect(seen).toEqual([]);
    expect(app.events).toHaveLength(1);
  });
});

describe('outbound outside a request', () => {
  it('changes nothing', async () => {
    expect(await (await fetch(`${internalUrl}/cron`)).text()).toBe('INTERNAL');
    expect(await httpGet(`${internalUrl}/cron`)).toBe('INTERNAL');
    expect(app.events).toEqual([]);
  });

  it('is reported active, with no internal error', () => {
    expect(hookReport().hooks.find((h) => h.name === 'net.connect')?.status).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
