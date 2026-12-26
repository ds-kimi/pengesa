import net from 'node:net';
import { type RateLimitStore, sharedState, VERSION } from '@pengesa/core';
import { afterEach, expect, it } from 'vitest';
import { startApp, type TestApp } from '../support/app.ts';
import { settle } from './support.ts';

let app: TestApp;
afterEach(async () => {
  await app.server.close();
  sharedState(VERSION).slots.clear();
});

it('a handler is told that the client left while a slow store was asked', async () => {
  const heard: string[] = [];
  const counts = { current: 1, previous: 0, windowStart: Date.now() };
  let isAsked = false;
  const hit = () => {
    isAsked = true;
    return settle(60).then(() => counts);
  };
  const store = { hit, peek: async () => counts };
  app = await startApp(
    { mode: 'block', rateLimits: [{ id: 'l', limit: 20, window: '1m' }] },
    {
      '/x': (req, res) => {
        for (const event of ['aborted', 'close']) req.on(event, () => heard.push(`req ${event}`));
        res.on('close', () => heard.push('res close'));
      },
    },
    { store: store as unknown as RateLimitStore },
  );
  const socket = net.connect(Number(new URL(app.server.url).port), '127.0.0.1');
  socket.write('GET /x HTTP/1.1\r\nHost: x\r\n\r\n');
  await expect.poll(() => isAsked, { interval: 5, timeout: 5_000 }).toBe(true);
  socket.destroy();
  await expect.poll(() => heard.length).toBe(3);
  expect(heard.sort()).toEqual(['req aborted', 'req close', 'res close']);
});
