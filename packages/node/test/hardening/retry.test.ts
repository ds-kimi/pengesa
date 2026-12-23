import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';

// A client library or a `catch` that tries again must meet the same answer:
// what was refused once in a request stays refused, and is reported once.

const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-retry-'));
const inner = http.createServer((_req, res) => res.end('INTERNAL'));
let connections = 0;
inner.on('connection', () => connections++);
let innerUrl = '';
let app: TestApp;
const db = new Database(':memory:');

const thrice =
  (run: (value: string) => unknown): Handler =>
  async (req, res) => {
    const outcomes: string[] = [];
    for await (const _ of req);
    for (let i = 0; i < 3; i++) {
      try {
        await run(param(req.url, 'v'));
        outcomes.push('through');
      } catch {
        outcomes.push('refused');
      }
    }
    seen.push(outcomes);
    res.end();
  };
const seen: string[][] = [];

beforeAll(async () => {
  fs.mkdirSync(join(root, 'public'));
  fs.writeFileSync(join(root, 'secret.txt'), 'SECRET');
  await new Promise<void>((resolve) => inner.listen(0, '127.0.0.1', resolve));
  innerUrl = `http://127.0.0.1:${(inner.address() as AddressInfo).port}/`;
  app = await startApp(
    {
      mode: 'block',
      rules: { 'ssrf.sink': 'block', 'path.sink': 'block', 'input.untracked': 'block' },
      outbound: { allow: ['api.example.com', '127.0.0.1'] },
    },
    {
      '/fetch': thrice((url) => fetch(url)),
      '/file': thrice((name) => fs.readFileSync(join(root, 'public', name))),
      '/file-promise': thrice((name) => fs.promises.readFile(join(root, 'public', name))),
      '/untracked': thrice(() => db.prepare('SELECT 1').all()),
      '/unlisted': thrice(() => fetch(innerUrl.replace('127.0.0.1', 'localhost'))),
    },
  );
});

afterAll(async () => {
  await app.server.close();
  inner.close();
  db.close();
  fs.rmSync(root, { recursive: true });
});

const UNREAD: RequestInit = {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'content-encoding': 'compress' },
  body: Uint8Array.of(0, 1, 2, 255, 254),
};

it.each([
  ['/fetch', () => innerUrl, 'ssrf.sink'],
  ['/file', () => '../secret.txt', 'path.sink'],
  ['/file-promise', () => '../secret.txt', 'path.sink'],
  ['/unlisted', () => '', 'outbound.deny'],
  // A body in an encoding that cannot be read.
  ['/untracked', () => 'x', 'input.untracked', UNREAD],
] as [string, () => string, string, RequestInit?][])(
  '%s refuses every attempt and reports one',
  async (path, value, rule, init = {}) => {
    seen.length = 0;
    app.events.length = 0;
    connections = 0;
    await fetch(`${app.server.url}${path}?v=${encodeURIComponent(value())}`, init);
    await expect.poll(() => seen).toEqual([['refused', 'refused', 'refused']]);
    expect(connections).toBe(0);
    expect(app.events.flatMap((event) => event.findings.map((f) => f.ruleId))).toEqual([rule]);
  },
);
