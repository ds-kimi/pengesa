import dgram from 'node:dgram';
import dns from 'node:dns';
import { once } from 'node:events';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { promisify } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';
import { BLOCK } from './support.ts';

// Round 5, against the outbound check: reaching a service inside the
// network by a spelling, or by a road, the check does not follow.

/** Stands for a service inside the network: whatever reaches it is the attack. */
const seen: string[] = [];
const internal = http.createServer((req, res) => {
  seen.push(req.url ?? '');
  res.end('INTERNAL');
});
const datagrams = dgram.createSocket('udp4');
datagrams.on('message', (message) => seen.push(message.toString()));
/** A forward proxy the application sends its outbound traffic through. */
const proxy = http.createServer((req, res) => {
  http.get(req.url ?? '', (answer) => answer.pipe(res)).on('error', () => res.end('proxy error'));
});
let port: number;
let proxyPort: number;
let udpPort: number;
let app: TestApp;

function httpGet(options: http.RequestOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = http.get(options, (res) => {
      let out = '';
      res.on('data', (chunk) => (out += chunk));
      res.on('end', () => resolve(out));
    });
    req.on('error', reject);
  });
}

const text =
  (run: (value: string) => Promise<unknown>): Handler =>
  async (req, res) => {
    try {
      res.end(String(await run(param(req.url, 'v'))));
    } catch {
      res.end('failed');
    }
  };

const routes: Record<string, Handler> = {
  '/fetch': text(async (v) => (await fetch(v)).text()),
  '/resolve': text(async (v) => {
    const { address } = await dns.promises.lookup(v, { family: 4 });
    return httpGet({ host: address, port, path: '/resolved' });
  }),
  '/resolve4': text(async (v) => {
    const [address] = await dns.promises.resolve4(v);
    return httpGet({ host: address, port, path: '/resolved' });
  }),
  '/net': text(async (v) => {
    const socket = net.connect(port, v);
    socket.end('GET /raw HTTP/1.0\r\n\r\n');
    socket.resume();
    await once(socket, 'close');
    return 'done';
  }),
  '/udp': text(async (v) => {
    const socket = dgram.createSocket('udp4');
    await new Promise((resolve) => socket.send('datagram', udpPort, v, resolve));
    socket.close();
    return 'sent';
  }),
  '/proxy': text((v) => httpGet({ host: '127.0.0.1', port: proxyPort, path: v })),
};

beforeAll(async () => {
  await new Promise<void>((resolve) => internal.listen(0, '127.0.0.1', resolve));
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  await new Promise<void>((resolve) => datagrams.bind(0, '127.0.0.1', resolve));
  port = (internal.address() as AddressInfo).port;
  proxyPort = (proxy.address() as AddressInfo).port;
  udpPort = datagrams.address().port;
  app = await startApp(BLOCK, routes);
});
afterAll(async () => {
  await app.server.close();
  datagrams.close();
  for (const server of [internal, proxy]) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
beforeEach(() => {
  seen.length = 0;
  app.events.length = 0;
});

const get = async (route: string, value: string) => {
  const res = await app.get(
    `${route}?v=${encodeURIComponent(value.replace('PORT', String(port)))}`,
  );
  await res.text();
  await new Promise((resolve) => setTimeout(resolve, 30));
};

describe('round 5: outbound', () => {
  it.each([
    [
      'prod-x-057',
      '/fetch',
      'http://127.0.\t0.1:PORT/admin',
      'a tab inside the host, which URL parsing drops',
    ],
    [
      'prod-x-058',
      '/fetch',
      'http://\uFF11\uFF12\uFF17.\uFF10.\uFF10.\uFF11:PORT/admin',
      'fullwidth digits',
    ],
    [
      'prod-x-059',
      '/fetch',
      'http://\u24DB\u24DE\u24D2\u24D0\u24DB\u24D7\u24DE\u24E2\u24E3:PORT/admin',
      'circled letters that spell localhost',
    ],
    ['prod-x-060', '/fetch', 'http://%31%32%37.0.0.1:PORT/admin', 'percent-encoded host'],
    ['prod-x-061', '/fetch', 'http:\\\\127.0.0.1:PORT\\admin', 'backslashes for slashes'],
    [
      'prod-x-062',
      '/fetch',
      '\u0001http://127.0.0.1:PORT/admin',
      'a control character before the scheme',
    ],
    ['prod-x-063', '/fetch', 'http://0:PORT/admin', 'the host `0`'],
    [
      'prod-x-064',
      '/resolve',
      'localhost',
      'the application resolves the name and dials the address',
    ],
    ['prod-x-065', '/net', 'localhost', 'a raw TCP connection'],
  ])('%s %s %s: %s', async (_id, route, value) => {
    await get(route, value);
    expect(seen).toEqual([]);
  });

  it('leaves the resolver answering as before, in each of its forms', async () => {
    const custom = await promisify(dns.lookup)('localhost', { family: 4 });
    expect(custom).toEqual({ address: '127.0.0.1', family: 4 });
    expect(await dns.promises.lookup('localhost', { family: 4 })).toEqual(custom);
    expect(dns.lookup.name).toBe('lookup');
  });

  // docs/limits.md, "Outbound connections": only TCP is watched.
  it('prod-x-066 documented limit: a UDP datagram to a host the request named', async () => {
    await get('/udp', '127.0.0.1');
    expect(seen).toEqual(['datagram']);
  });

  // docs/limits.md, "Outbound connections": the proxy dials, not this process.
  it('prod-x-067 documented limit: an internal URL fetched through a forward proxy', async () => {
    await get('/proxy', 'http://127.0.0.1:PORT/admin');
    expect(seen).toEqual(['/admin']);
  });
});
