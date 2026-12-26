import { once } from 'node:events';
import http2 from 'node:http2';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Rule } from '@pengesa/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LIMITS, type LingerLimits } from '../../src/dispatch/layer/socket/discard.ts';
import { discardStream } from '../../src/dispatch/layer/socket/stream.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, users } from './support.ts';

// Behind a proxy, many clients share one HTTP/2 connection. Node keeps the
// uploads that nobody read, and refuses new streams when it holds 10 MB of them.

const refuseBad: Rule = {
  id: 'test.bad',
  level: 'stable',
  phase: 'request',
  description: 'refuses /bad',
  check: (request) => (request.path === '/bad' ? { reason: 'bad path' } : undefined),
};

const db = users();
let app: TestApp;
beforeAll(async () => {
  app = await startApp(BLOCK, {}, { rules: [refuseBad] });
});
afterAll(() => app.server.close());

/** Serves `server` on one connection, over which `ask` sends uploads of `size` bytes. */
async function connection(server: http2.Http2Server) {
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const client = http2.connect(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const open = (path: string) => client.request({ ':path': path, ':method': 'POST' });
  const ask = async (size: number, path: string) => {
    const stream = open(path);
    let status = 0;
    stream.on('response', (headers) => (status = Number(headers[':status'])));
    stream.on('error', () => {});
    stream.resume().end(Buffer.alloc(size, 'x'));
    await new Promise((done) => stream.once('close', done));
    return status;
  };
  const stop = () => {
    client.destroy();
    server.close();
  };
  return { open, ask, stop };
}

const compat = () => http2.createServer((_req, res) => void res.end('ok'));
const raw = () =>
  http2.createServer().on('stream', (stream: http2.ServerHttp2Stream) => {
    stream.respond({ ':status': 200 });
    stream.end('ok');
  });

it.each([
  ['a compatibility server', compat],
  ['raw streams', raw],
])('uploads that were refused leave the connection to the others: %s', async (_name, make) => {
  const { ask, stop } = await connection(make());
  const refused: number[] = [];
  for (let i = 0; i < 6; i++) refused.push(await ask(3e6, '/bad'));
  expect(refused).toEqual(Array(6).fill(403));
  expect(await ask(10, '/')).toBe(200);
  stop();
});

it('a handler that was reading gets neither the rest nor an end', async () => {
  const seen = { bytes: 0, end: false };
  const server = http2.createServer((req) => {
    req.on('data', (chunk: Buffer) => {
      seen.bytes += chunk.length;
    });
    req.on('end', () => {
      seen.end = true;
    });
    req.once('data', () => db.attempt(ATTACK));
  });
  const { open, stop } = await connection(server);
  const stream = open(`/?name=${encodeURIComponent(ATTACK)}`).resume();
  stream.write('first');
  const [headers] = await once(stream, 'response');
  expect(headers[':status']).toBe(403);
  stream.end(Buffer.alloc(1e5, 'x'));
  await once(stream, 'close');
  await sleep(20);
  expect(seen).toEqual({ bytes: 5, end: false });
  expect(db.ran).toEqual([]);
  stop();
});

it.each<[string, Partial<LingerLimits>]>([
  ['sends nothing', { idleMs: 100 }],
  ['takes too long', { totalMs: 100 }],
  ['sends too much', { bytes: 1000 }],
])('the stream is closed when the client %s', async (_name, limits) => {
  const server = http2.createServer((_req, res) => {
    res.writeHead(403).end('no');
    discardStream(res.stream, { ...LIMITS, ...limits });
  });
  const { open, stop } = await connection(server);
  const stream = open('/').resume();
  stream.on('error', () => {});
  const drip = setInterval(() => limits.idleMs ?? stream.write('x'.repeat(200)), 10);
  await new Promise((done) => stream.once('close', done));
  clearInterval(drip);
  expect(stream.rstCode).toBe(http2.constants.NGHTTP2_CANCEL);
  stop();
});
