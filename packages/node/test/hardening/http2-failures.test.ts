import { once } from 'node:events';
import http2, { type ServerHttp2Stream } from 'node:http2';
import type { AddressInfo, Server } from 'node:net';
import { sharedState, VERSION } from '@pengesa/core';
import { afterEach, describe, expect, it } from 'vitest';
import { startApp, type TestApp } from '../support/app.ts';
import { settle } from './support.ts';

let app: TestApp;
let other: Server | undefined;
afterEach(async () => {
  other?.close();
  other = undefined;
  await app.server.close();
  sharedState(VERSION).slots.clear();
});

async function listen(server: Server): Promise<string> {
  other = server;
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("count: 'failures' over HTTP/2, for a client that lets no body through", () => {
  const compat = () =>
    http2.createServer((_req, res) => {
      res.statusCode = 401;
      res.end('wrong');
    });
  const raw = () =>
    http2.createServer().on('stream', (stream: ServerHttp2Stream) => {
      stream.respond({ ':status': 401 });
      stream.end('wrong');
    });

  it.each([
    ['compatibility', compat, true],
    ['compatibility', compat, false],
    ['stream', raw, true],
    ['stream', raw, false],
  ])('%s server, streams closed: %#', async (_, create, closes) => {
    const limit = { id: 'l', path: '/login', limit: 2, window: '1m', count: 'failures' } as const;
    app = await startApp({ mode: 'block', rateLimits: [limit] }, {});
    const address = await listen(create());
    const client = http2.connect(`http://${address}`, { settings: { initialWindowSize: 0 } });
    client.on('error', () => {});
    await once(client, 'remoteSettings');
    await settle();
    const got: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      const stream = client.request({ ':path': '/login' });
      stream.on('error', () => {});
      const [headers] = await once(stream, 'response');
      got.push(headers[':status']);
      if (closes) stream.close(http2.constants.NGHTTP2_CANCEL);
      await settle(20);
    }
    client.destroy();
    expect(got).toEqual([401, 401, 429, 429]);
  });
});
