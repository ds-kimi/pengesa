import http from 'node:http';
import net from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { startServer, type TestServer } from '../support/server.ts';
import { BLOCK } from './support.ts';

// An egress proxy is often on this machine or inside the network. Its address
// says nothing about the public host a client named.
let app: TestApp;
let proxy: TestServer;
let agent: http.Agent;

/** An agent that opens a connection to `port`, as a proxy agent does, and hands it over open. */
function connected(port: number): http.Agent {
  const made = new http.Agent({ keepAlive: true });
  made.createConnection = ((_: unknown, done: (error: null, socket: net.Socket) => void) => {
    const socket = net.connect(port, '127.0.0.1', () => done(null, socket));
  }) as never;
  return made;
}

const text = (url: string, through: http.Agent, headers = {}) =>
  new Promise<string>((resolve, reject) => {
    const request = http.get(url, { agent: through, headers }, (res) => {
      res.setEncoding('utf8').once('data', resolve).resume();
    });
    request.on('error', reject);
  });

beforeAll(async () => {
  proxy = await startServer((_, res) => void res.end('proxied'));
  const port = Number(new URL(proxy.url).port);
  agent = connected(port);
  app = await startApp(BLOCK, {
    '/named': async (req, res) => void res.end(await text(`http://${param(req.url, 'v')}/`, agent)),
    '/odd': async (req, res) =>
      void res.end(await text(`http://${param(req.url, 'v')}/`, agent, { host: 'app:99999' })),
    // The application resolved the name itself and dials the address.
    '/pinned': async (req, res) =>
      void res.end(await text(`http://${param(req.url, 'v')}:${port}/`, agent)),
  });
});

afterAll(async () => {
  agent.destroy();
  await Promise.all([app.server.close(), proxy.close()]);
});

it('lets a public host through a proxy at a private address, on a new and a kept socket', async () => {
  for (let i = 0; i < 2; i++) {
    const res = await app.get('/named?v=example.com');
    expect([res.status, await res.text()]).toEqual([200, 'proxied']);
  }
  expect(app.events).toEqual([]);
});

it('leaves alone a request whose `Host` is no host', async () => {
  expect((await app.get('/odd?v=example.com')).status).toBe(200);
  expect(app.errors).toEqual([]);
});

it('still refuses a public name dialled at a private address on its own port', async () => {
  expect((await app.get('/pinned?v=example.com')).status).toBe(403);
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['ssrf.sink']);
});
