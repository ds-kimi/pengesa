import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type BatchedSink, webhookSink } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { fileSink } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, settle, users } from './support.ts';

// The webhook of the events is reached from the request that caused them.
// A client that names its host, or an `outbound.allow` without it, must not
// stop the alert.

const received: string[] = [];
const hook = http.createServer((req, res) => {
  req.on('data', (chunk: Buffer) => received.push(chunk.toString()));
  req.on('end', () => res.end());
});
const dir = mkdtempSync(join(tmpdir(), 'pengesa-own-delivery-'));
const log = join(dir, 'events.jsonl');
const db = users();
let url: string;
let app: TestApp;
let sink: BatchedSink;

beforeAll(async () => {
  await new Promise<void>((resolve) => hook.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(hook.address() as AddressInfo).port}/`;
  sink = webhookSink({ url, flushMs: 10 });
  app = await startApp(
    { ...BLOCK, outbound: { allow: ['api.example.com'] } },
    {
      '/find': (req, res) => {
        db.attempt(param(req.url, 'name'));
        res.end();
      },
      '/flush': async (req, res) => {
        db.attempt(param(req.url, 'name'));
        await sink.flush();
        res.end();
      },
      '/fetch': async (req, res) => {
        await fetch(param(req.url, 'to')).catch(() => {});
        res.end();
      },
    },
    { sinks: [sink, fileSink({ path: log, flushMs: 10 })] },
  );
});
afterAll(() => {
  app.server.close();
  hook.close();
  rmSync(dir, { recursive: true });
});
beforeEach(() => void received.splice(0));

const query = (values: Record<string, string>) => new URLSearchParams(values).toString();

it.each(['/find', '/flush'])('sends the event of %s to a host the client named', async (path) => {
  await app.get(`${path}?${query({ name: ATTACK, to: url })}`);
  await settle(100);
  expect(received.join()).toContain('sqli.sink');
  expect(received.join()).not.toContain('ssrf.sink');
  expect(received.join()).not.toContain('outbound.deny');
});

it('writes the event to a file the client named', async () => {
  const before = existsSync(log) ? readFileSync(log, 'utf8').length : 0;
  await app.get(`/find?${query({ name: ATTACK, file: log })}`);
  await settle(100);
  const written = readFileSync(log, 'utf8').slice(before);
  expect(written).toContain('sqli.sink');
  expect(written).not.toContain('path.sink');
});

it('still refuses the application the same host', async () => {
  const answer = await app.get(`/fetch?${query({ to: url })}`);
  await settle(100);
  expect(answer.status).toBe(403);
  expect(received.join()).toMatch(/outbound\.deny|ssrf\.sink/);
});
