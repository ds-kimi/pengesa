import fs from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineDetector, type SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, guardJob, install, isBlockedError } from '../../src/index.ts';

// Jobs, calls at startup, HTTP/2 streams and the sinks' own calls.

const dir = fs.mkdtempSync(join(tmpdir(), 'pengesa-detect-jobs-'));
const log = join(dir, 'events.log');
const events: SecurityEvent[] = [];
const errors: unknown[] = [];
const queries: string[] = [];
const writes: Promise<void>[] = [];
let isOver = false;
const file = {
  name: 'file',
  write: (event: SecurityEvent) => {
    if (isOver) return undefined;
    events.push(event);
    const written = fs.promises.appendFile(log, `${JSON.stringify(event)}\n`);
    writes.push(written);
    return written;
  },
};
install(
  { mode: 'block', rules: { 'app.digest': 'block', 'app.outside': 'block', 'app.trap': 'block' } },
  {
    log: false,
    sinks: [file],
    onError: (error) => errors.push(error),
    detectors: [
      defineDetector({
        id: 'app.digest',
        on: 'sql',
        routes: ['JOB /digest'],
        jobs: true,
        why: 'the digest runs one query',
        check: ({ call, request }) => {
          expect(request).toBeUndefined();
          return call.shape === 'select name from users where id = ?'
            ? undefined
            : { reason: 'another query' };
        },
      }),
      defineDetector({
        id: 'app.outside',
        on: 'sql',
        routes: ['JOB /'],
        jobs: true,
        why: 'only in calls that belong to no request and no named job',
        check: ({ call }) => (call.text.includes('nightly') ? { reason: 'nightly' } : undefined),
      }),
      defineDetector({
        id: 'app.every-query',
        on: 'sql',
        jobs: true,
        why: 'to see them all',
        check: ({ call }) => void queries.push(call.text),
      }),
      defineDetector({
        id: 'app.writes',
        on: 'file',
        jobs: true,
        why: 'nothing is written',
        check: ({ call }) => (call.op === 'write' ? { reason: 'a write' } : undefined),
      }),
      defineDetector({
        id: 'app.trap',
        on: 'request',
        routes: ['/trap'],
        why: 'nobody links there',
        check: () => ({ reason: 'the trap' }),
      }),
    ],
  },
);
const db = guard(new Database(':memory:'));
const ids = () => events.flatMap((event) => event.findings.map((f) => f.ruleId));
db.exec('CREATE TABLE users (id INT, name TEXT)');
const atStartup = [...queries];

beforeEach(() => {
  events.length = 0;
  errors.length = 0;
});
// Removing the folder is a write that `app.writes` reports: the sink would make the file again.
afterAll(async () => {
  isOver = true;
  await Promise.allSettled(writes);
  fs.rmSync(dir, { recursive: true });
});

describe('detectors with jobs: true', () => {
  it('see the calls made at startup, outside any request', () => {
    expect(atStartup).toEqual(['CREATE TABLE users (id INT, name TEXT)']);
  });

  it('refuse a call that belongs to no request and no job, as `JOB /`', () => {
    const nightly = () => db.prepare('SELECT name FROM users -- nightly').all();
    expect(nightly).toThrow(expect.objectContaining({ code: 'PENGESA_BLOCKED' }));
    expect(ids()).toEqual(['app.outside']);
    expect(guardJob('other', nightly)()).toEqual([]);
  });

  it('hold the job they name to its queries', () => {
    const run = (sql: string) => db.prepare(sql).all();
    const digest = guardJob('digest', run);
    expect(digest('SELECT name FROM users WHERE id = 5')).toEqual([]);
    let refused: unknown;
    try {
      digest('SELECT name FROM users WHERE id = 5 OR 1=1');
    } catch (error) {
      refused = error;
    }
    expect(isBlockedError(refused)).toBe(true);
    expect(events[0]?.request).toMatchObject({ method: 'JOB', path: '/digest' });
    expect(guardJob('other', run)('SELECT 1 AS one')).toEqual([{ one: 1 }]);
    expect(ids()).toEqual(['app.digest']);
  });

  it('do not see what the event sinks write', async () => {
    fs.writeFileSync(join(dir, 'a.txt'), 'x');
    await expect.poll(() => fs.existsSync(log)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ids()).toEqual(['app.writes']);
    expect(errors).toEqual([]);
  });
});

describe('request detectors', () => {
  it('answer an HTTP/2 stream and a compatibility request', async () => {
    const raw = http2.createServer();
    raw.on('stream', (stream) => stream.end('handler'));
    const compat = http2.createServer((_req, res) => void res.end('handler'));
    for (const server of [raw, compat]) {
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const client = http2.connect(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      const status = (path: string) =>
        new Promise((resolve, reject) => {
          const stream = client.request({ ':path': path });
          stream.on('response', (headers) => resolve(headers[':status']));
          stream.on('error', reject);
          stream.resume();
        });
      expect(await status('/trap')).toBe(403);
      expect(await status('/')).toBe(200);
      client.close();
      server.close();
    }
    expect(ids()).toEqual(['app.trap', 'app.trap']);
  });

  it('refuse a handshake, with an answer on its socket', async () => {
    const server = http.createServer();
    server.on('upgrade', (_req, socket) => socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const headers = { connection: 'Upgrade', upgrade: 'other' };
    const answer = await new Promise((resolve) =>
      http.get({ port, host: '127.0.0.1', path: '/trap', headers }, resolve).on('error', resolve),
    );
    server.close();
    expect((answer as http.IncomingMessage).statusCode).toBe(403);
    expect(events[0]).toMatchObject({ type: 'block', findings: [{ ruleId: 'app.trap' }] });
  });
});
