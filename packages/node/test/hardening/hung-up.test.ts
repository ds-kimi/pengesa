import { once } from 'node:events';
import http from 'node:http';
import http2 from 'node:http2';
import type { AddressInfo, Server } from 'node:net';
import { type RateLimitStore, sharedState, VERSION, type WindowCounts } from '@pengesa/core';
import { afterEach, expect, it } from 'vitest';
import { install } from '../../src/index.ts';
import { settle } from './support.ts';

// A client that hangs up while a shared store is asked about its rate limit:
// it stays refused, and its reset does not end the process.

const open: Array<() => void> = [];
afterEach(() => {
  for (const close of open.splice(0)) close();
  sharedState(VERSION).slots.clear();
});

const reached: string[] = [];
const servers: Record<string, () => Server> = {
  'HTTP/1.1': () => http.createServer((_req, res) => void res.end(String(reached.push('http')))),
  'HTTP/2': () => http2.createServer((_req, res) => void res.end(String(reached.push('http2')))),
  'an HTTP/2 stream': () =>
    http2.createServer().on('stream', (stream) => {
      stream.on('error', () => {});
      reached.push('stream');
    }),
};

/** Sends one request, and hangs up as soon as the store is asked. */
async function hangUp(name: string, current: number, code: number): Promise<void> {
  reached.length = 0;
  const counts: WindowCounts = { current, previous: 0, windowStart: Date.now() };
  let asked = false;
  let answered = false;
  const hit = async () => {
    asked = true;
    await settle(80);
    answered = true;
    return counts;
  };
  const store = { hit, peek: async () => counts, reset() {}, close() {} };
  install(
    { mode: 'block', rateLimits: [{ id: 'all', limit: 5, window: '1m' }] },
    { log: false, sinks: [], status: false, store: store as unknown as RateLimitStore },
  );
  const server = servers[name]?.() as Server;
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  open.push(() => server.close());
  const ready = () => expect.poll(() => asked, { interval: 5 }).toBe(true);
  if (name === 'HTTP/1.1') {
    const request = http.get(url).on('error', () => {});
    await ready();
    request.destroy();
  } else {
    const session = http2.connect(url);
    open.push(() => session.destroy());
    const stream = session.request({ ':path': '/' }).on('error', () => {});
    await ready();
    stream.close(code);
  }
  await expect.poll(() => answered).toBe(true);
  await settle(40);
}

const { NGHTTP2_CANCEL } = http2.constants;

it.each(Object.keys(servers))('over its limit, it does not reach the handler: %s', async (name) => {
  await hangUp(name, 99, NGHTTP2_CANCEL);
  expect(reached).toEqual([]);
});
