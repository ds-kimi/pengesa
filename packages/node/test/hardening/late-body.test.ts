import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';
import { BLOCK } from './support.ts';

// A client sends its head, waits until the application called its own
// service or read its own file, and then sends a body that names the same
// one. What was found clean before says nothing about the body.

const seen: string[] = [];
const internal = http.createServer((req, res) => {
  seen.push(req.url ?? '');
  res.end('INTERNAL');
});
const db = new DatabaseSync(':memory:');
const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-late-'));
const file = join(root, 'settings.json');
let base = '';
let app: TestApp;

const target = async (req: http.IncomingMessage) =>
  (JSON.parse(await readBody(req)) as { v: string }).v;

const routes: Record<string, Handler> = {
  '/fetch': async (req, res) => {
    await (await fetch(`${base}/session`)).text();
    res.end(await (await fetch(await target(req))).text());
  },
  '/http': async (req, res) => {
    const get = (url: string) =>
      new Promise((resolve, reject) => {
        http.get(url, (answer) => answer.resume().on('end', resolve)).on('error', reject);
      });
    await get(`${base}/session`);
    await get(await target(req));
    res.end('done');
  },
  '/file': async (req, res) => {
    fs.readFileSync(file);
    res.end(fs.readFileSync(await target(req)));
  },
  '/query': async (req, res) => {
    db.prepare(`SELECT ${PAYLOAD}`).all();
    db.prepare(`SELECT ${await target(req)}`).all();
    res.end('done');
  },
};

/** The payload, already in a query of the application when the body names it. */
const PAYLOAD = '1 OR 1=1';

/** Sends `body` once the handler had time for its own calls. */
function sendLate(path: string, body: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const headers = { 'content-type': 'application/json', 'content-length': body.length };
    const req = http.request(`${app.server.url}${path}`, { method: 'POST', headers }, (res) => {
      res.resume().on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.flushHeaders();
    setTimeout(() => req.end(body), 80);
  });
}

beforeAll(async () => {
  fs.writeFileSync(file, 'SETTINGS');
  await new Promise<void>((resolve) => internal.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(internal.address() as AddressInfo).port}`;
  app = await startApp(BLOCK, routes);
});

afterAll(async () => {
  await app.server.close();
  internal.closeAllConnections();
  internal.close();
  fs.rmSync(root, { recursive: true });
});

it.each([
  ['/fetch', 'ssrf.sink'],
  ['/http', 'ssrf.sink'],
  // The query makes the paths of this request worth looking at from the start.
  ['/file?x=..%2Fa', 'path.sink'],
])('%s compares with the body what it found clean before it', async (path, rule) => {
  seen.length = 0;
  app.events.length = 0;
  const v = rule === 'path.sink' ? file : `${base}/admin`;
  expect(await sendLate(path, JSON.stringify({ v }))).toBe(403);
  expect(seen).not.toContain('/admin');
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual([rule]);
});

it('looks again at a query it found clean before the body', async () => {
  app.events.length = 0;
  expect(await sendLate('/query', JSON.stringify({ v: PAYLOAD }))).toBe(403);
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['sqli.sink']);
});

it('says nothing about the calls of the application itself', async () => {
  app.events.length = 0;
  await sendLate('/fetch', JSON.stringify({ v: 'not a url' }));
  expect(app.events).toEqual([]);
});
