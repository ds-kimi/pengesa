import { once } from 'node:events';
import http from 'node:http';
import http2 from 'node:http2';
import type { AddressInfo, Server } from 'node:net';
import { sharedState, VERSION } from '@pengesa/core';
import { afterEach, expect, it } from 'vitest';
import { install } from '../../src/index.ts';
import { ATTACK, BLOCK, users } from './support.ts';

// A refusal has a body, and there are requests and servers that take none, and
// applications whose own hooks throw when it is written.

let server: Server;
let reached = 0;
afterEach(() => {
  server.close();
  reached = 0;
  errors.length = 0;
  sharedState(VERSION).slots.clear();
});

const errors: unknown[] = [];
async function refusing(made: Server, status = 403): Promise<string> {
  install(
    { mode: 'block', deny: { ips: ['127.0.0.1'] } },
    {
      ...{ log: false, sinks: [], status: false },
      onError: (error) => errors.push(error),
      blockResponse: () => ({ status, contentType: 'text/plain', body: 'refused' }),
    },
  );
  server = made;
  await once(server.listen(0, '127.0.0.1'), 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const strict = () =>
  http.createServer({ rejectNonStandardBodyWrites: true }, (_req, res) => {
    reached++;
    res.end();
  });

it.each([
  ['HEAD', 403],
  ['GET', 204],
])('a strict server refuses %s with %i', async (method, status) => {
  const url = await refusing(strict(), status);
  expect((await fetch(url, { method })).status).toBe(status);
  expect(reached).toBe(0);
  expect(errors).toEqual([]);
});

it.each([
  ['the compatibility API', () => http2.createServer(() => void reached++)],
  ['a stream', () => http2.createServer().on('stream', () => void reached++)],
])('and HTTP/2 does: %s', async (_name, made) => {
  const session = http2.connect(await refusing(made()));
  const [headers] = await once(session.request({ ':method': 'HEAD' }), 'response');
  expect(headers[':status']).toBe(403);
  session.destroy();
  expect(reached).toBe(0);
  expect(errors).toEqual([]);
});

it('a call stays refused when a hook of the application throws on the answer', async () => {
  const db = users();
  const log = { log: false as const, sinks: [], status: false as const };
  install(BLOCK, { ...log, onError: (error) => errors.push(error) });
  server = http.createServer((req, res) => {
    res.writeHead = () => {
      throw new Error('no session');
    };
    db.attempt(new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '');
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const { port } = server.address() as AddressInfo;
  const asked = fetch(`http://127.0.0.1:${port}/?name=${encodeURIComponent(ATTACK)}`);
  await expect(asked).rejects.toThrow('fetch failed');
  expect(db.ran).toEqual([]);
  expect(String(errors)).toContain('no session');
});
