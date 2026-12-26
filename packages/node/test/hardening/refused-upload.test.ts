import { once } from 'node:events';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { sharedState, VERSION } from '@pengesa/core';
import { afterEach, expect, it } from 'vitest';
import { LIMITS, type LingerLimits } from '../../src/dispatch/layer/socket/discard.ts';
import { readRestFirst } from '../../src/dispatch/layer/socket/linger.ts';
import { startApp } from '../support/app.ts';
import { ATTACK, BLOCK, users } from './support.ts';

// A client that is still sending its body when it is refused: it must get the
// answer and not a reset connection, and must not be able to stay for ever.

const PART = Buffer.alloc(64 * 1024, 'x');
let stop = async () => {};
afterEach(async () => {
  await stop();
  sharedState(VERSION).slots.clear();
});

/** Sends the head of an upload of `size` bytes, and gives what became of the connection. */
function upload(port: number, size: number, path = '/') {
  const socket = net.connect(port, '127.0.0.1');
  const got = { answer: '', end: '' };
  socket.on('data', (chunk) => {
    got.answer += chunk;
  });
  socket.on('end', () => {
    got.end ||= 'closed';
  });
  socket.on('error', (error: NodeJS.ErrnoException) => {
    got.end ||= error.code ?? 'error';
  });
  socket.write(
    `POST ${path} HTTP/1.1\r\nhost: x\r\nuser-agent: badclient\r\ncontent-length: ${size}\r\n\r\n`,
  );
  return { socket, got, answered: () => expect.poll(() => got.answer).toContain('403 Forbidden') };
}

/** A server that refuses each upload at once, under `limits`. */
async function refusing(limits: Partial<LingerLimits>): Promise<number> {
  const server = http.createServer((req, res) => {
    readRestFirst(req, { ...LIMITS, ...limits });
    res.writeHead(403, { connection: 'close' }).end('no');
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  stop = async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  };
  return (server.address() as AddressInfo).port;
}

it('a client that sends its body after the refusal has the answer and a clean end', async () => {
  let reached = 0;
  const app = await startApp(
    { mode: 'block', deny: { ips: ['127.0.0.1'] } },
    { '/': (_req, res) => void res.end(String(++reached)) },
  );
  stop = app.server.close;
  const parts = 80;
  const { socket, got, answered } = upload(
    Number(new URL(app.server.url).port),
    parts * PART.length,
  );
  await answered();
  for (let i = 0; i < parts; i++) {
    if (!socket.write(PART)) await once(socket, 'drain');
  }
  await expect.poll(() => got.end).toBe('closed');
  expect(got.answer).toContain('</html>');
  expect(reached).toBe(0);
  expect(app.errors).toEqual([]);
});

it('a handler that was reading gets neither the rest nor an end', async () => {
  const db = users();
  const seen = { bytes: 0, end: false };
  const app = await startApp(BLOCK, {
    '/': (req) => {
      req.on('data', (chunk: Buffer) => {
        seen.bytes += chunk.length;
      });
      req.on('end', () => {
        seen.end = true;
      });
      req.once('data', () => db.attempt(ATTACK));
    },
  });
  stop = app.server.close;
  const first = Buffer.from(JSON.stringify({ name: ATTACK }));
  const path = `/?name=${encodeURIComponent(ATTACK)}`;
  const port = Number(new URL(app.server.url).port);
  const { socket, got, answered } = upload(port, first.length + PART.length, path);
  socket.write(first);
  await answered();
  socket.write(PART);
  await expect.poll(() => got.end).toBe('closed');
  expect(seen).toEqual({ bytes: first.length, end: false });
  expect(db.ran).toEqual([]);
});

it('many slow clients are all gone when the time is up', async () => {
  const port = await refusing({ totalMs: 400 });
  const clients = Array.from({ length: 60 }, () => upload(port, 1e6));
  await Promise.all(clients.map(({ answered }) => answered()));
  const drip = setInterval(() => {
    for (const { socket } of clients) if (socket.writable) socket.write('x');
  }, 20);
  await expect.poll(() => clients.every(({ got }) => got.end), { timeout: 5000 }).toBe(true);
  clearInterval(drip);
  expect(sharedState(VERSION).slots.get('node.lingering')).toBe(0);
});

it('and so is one that sends nothing, or too much', async () => {
  const quiet = upload(await refusing({ idleMs: 200 }), 1e6);
  await expect.poll(() => quiet.got.end, { timeout: 5000 }).toBe('closed');
  await stop();
  const large = upload(await refusing({ bytes: 2 * PART.length }), 1e9);
  await large.answered();
  while (!large.got.end) {
    large.socket.write(PART);
    await sleep(5);
  }
  expect(large.socket.bytesWritten).toBeLessThan(100 * PART.length);
});

it('past the number of connections kept, one is closed at once', async () => {
  const port = await refusing({ connections: 2 });
  const kept = [upload(port, 1e6), upload(port, 1e6)];
  await Promise.all(kept.map(({ answered }) => answered()));
  const next = upload(port, 1e6);
  await expect.poll(() => next.got.end).toBe('closed');
  expect(kept.map(({ got }) => got.end)).toEqual(['', '']);
});
