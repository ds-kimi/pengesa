import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http2 from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Rule, sharedState, VERSION } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, outcome, settle, users } from './support.ts';

// Round 7, structural gaps F7: an HTTP/2 server that answers with the core
// `stream` event, as raw h2 servers and gRPC do, saw no request at all.

const db = users();
let app: TestApp;

const refuseBad: Rule = {
  id: 'test.bad',
  level: 'stable',
  phase: 'request',
  description: 'refuses /bad',
  check: (request) => (request.path === '/bad' ? { reason: 'bad path' } : undefined),
};

beforeAll(async () => {
  app = await startApp(BLOCK, {}, { rules: [refuseBad] });
});
afterAll(() => app.server.close());
beforeEach(() => {
  db.ran.length = 0;
  app.events.length = 0;
});

/** Serves `server`, sends one request, returns its status and how many requests were counted. */
async function ask(server: http2.Http2Server, path: string, body?: string) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const seen = () => sharedState(VERSION).counters.get('request.seen') ?? 0;
  const before = seen();
  const client = http2.connect(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const stream = client.request({ ':path': path, ':method': body ? 'POST' : 'GET' });
  let status = 0;
  stream.on('response', (headers) => (status = Number(headers[':status'])));
  stream.end(body);
  stream.resume();
  await once(stream, 'close');
  client.close();
  server.close();
  await settle();
  return { status, counted: seen() - before };
}

/** A raw h2 server: the handler reads the stream and its headers. */
function rawServer(name: (path: string, body: string) => string): http2.Http2Server {
  const server = http2.createServer();
  server.on('stream', (stream: http2.ServerHttp2Stream, headers) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => {
      db.attempt(name(String(headers[':path']), Buffer.concat(chunks).toString()));
      stream.respond({ ':status': 200 });
      stream.end('ok');
    });
  });
  return server;
}

describe('round 7: HTTP/2 stream API', () => {
  it('prod-x-124 audit repro: a `stream` listener inlines a value of `:path`', async () => {
    const server = rawServer((path) => param(path, 'name'));
    await ask(server, `/?name=${encodeURIComponent(ATTACK)}`);
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
    await ask(
      rawServer((path) => param(path, 'name')),
      '/?name=ann',
    );
    expect(db.ran).toHaveLength(1);
  });

  it('prod-x-125 the value in the body of the stream, read with `data` and `end`', async () => {
    const server = rawServer((_path, body) => (JSON.parse(body) as { name: string }).name);
    await ask(server, '/', JSON.stringify({ name: ATTACK }));
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });

  it('prod-x-126 the request layer answers a blocked stream with :status 403', async () => {
    const result = await ask(
      rawServer(() => 'ann'),
      '/bad',
    );
    expect(result.status).toBe(403);
    expect(db.ran).toHaveLength(0);
  });

  it('a compatibility server counts, captures and judges each request once', async () => {
    const compat = () =>
      http2.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          db.attempt((JSON.parse(Buffer.concat(chunks).toString()) as { name: string }).name);
          res.end('ok');
        });
      });
    const attack = await ask(compat(), '/', JSON.stringify({ name: ATTACK }));
    expect(attack.counted).toBe(1);
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
    const refused = await ask(compat(), '/bad', JSON.stringify({ name: 'ann' }));
    expect(refused).toEqual({ status: 403, counted: 1 });
    expect(app.events.filter((event) => event.findings[0]?.ruleId === 'test.bad')).toHaveLength(1);
    const clean = await ask(compat(), '/', JSON.stringify({ name: 'ann' }));
    expect(clean).toEqual({ status: 200, counted: 1 });
    expect(db.ran).toHaveLength(1);
  });
});

it('checks the file a stream answers with', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pengesa-h2-'));
  mkdirSync(join(root, 'public'));
  writeFileSync(join(root, 'secret.txt'), 'SECRET');
  writeFileSync(join(root, 'public', 'a.txt'), 'A');
  const files = () => {
    const server = http2.createServer();
    server.on('stream', (stream: http2.ServerHttp2Stream, headers) => {
      const name = param(String(headers[':path']), 'v');
      stream.respondWithFile(join(root, 'public', name), { ':status': 200 });
    });
    return server;
  };
  expect((await ask(files(), '/?v=a.txt')).status).toBe(200);
  expect(app.events).toEqual([]);
  expect((await ask(files(), '/?v=../secret.txt')).status).toBe(403);
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['path.sink']);
  rmSync(root, { recursive: true });
});
