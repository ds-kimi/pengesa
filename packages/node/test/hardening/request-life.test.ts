import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { defineDetector, neverFromClient, type Rule, sharedState, VERSION } from '@pengesa/core';
import { afterEach, describe, expect, it } from 'vitest';
import { install } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';
import { ATTACK, BLOCK, settle, users } from './support.ts';

// What a client can do to the life of its own request: leave a body unread,
// leave early, make the application's own code fail.

const db = users();
let app: TestApp;
afterEach(async () => {
  await app.server.close();
  sharedState(VERSION).slots.clear();
});

/** Windows refuses a symbolic link to most users, and lets anybody make a junction: a link there too. */
function leftLink(target: string, path: string): void {
  try {
    fs.symlinkSync(target, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
    fs.symlinkSync(target, path, 'junction');
  }
}

const refuseBad: Rule = {
  id: 'test.bad',
  level: 'stable',
  phase: 'request',
  description: 'refuses /bad',
  check: (request) => (request.path === '/bad' ? { reason: 'bad path' } : undefined),
};
const role = neverFromClient({ id: 'app.role', routes: ['/**'], fields: ['role'] });
const HELD = { mode: 'block', rules: { 'app.role': 'block' } } as const;

const seen = () => sharedState(VERSION).counters.get('request.seen') ?? 0;

/** Sends `text` as it is, leaves once `until` holds, and returns what came back. */
async function raw(text: string, until = (answer: string) => answer !== ''): Promise<string> {
  const socket = net.connect(Number(new URL(app.server.url).port), '127.0.0.1');
  let answer = '';
  socket.on('data', (chunk) => (answer += String(chunk)));
  socket.on('error', () => {});
  socket.write(text);
  await expect.poll(() => until(answer), { timeout: 4_000 }).toBe(true);
  // Time for what must not come: a second answer, or the rest of this one.
  await settle();
  socket.destroy();
  return answer;
}

const file = join(fs.mkdtempSync(join(tmpdir(), 'pengesa-life-')), 'secret.txt');
fs.writeFileSync(file, 'SECRET');
const ways: Record<string, Handler> = {
  '/end': (_req, res) => void res.end('SECRET'),
  '/head': (_req, res) => {
    res.writeHead(200, { 'x-a': 'SECRET' });
    res.end();
  },
  '/write': (_req, res) => {
    res.write('SECRET');
    setTimeout(() => res.end('SECRET'), 5);
  },
  '/pipe': (_req, res) => void fs.createReadStream(file).pipe(res),
  // As `compression` does: the methods are kept, then replaced.
  '/kept': (_req, res) => {
    const { write, end } = res;
    const out = new Writable({
      write: (chunk, encoding, done) => (write.call(res, chunk, encoding, () => {}), done()),
    });
    out.on('finish', () => end.call(res, '', 'utf8'));
    res.end = ((chunk: string) => (out.end(chunk), res)) as typeof res.end;
    res.end('SECRET');
  },
};

describe('a body the handler does not read', () => {
  const lengths = ['Content-Length: 5\r\n', 'Transfer-Encoding: chunked\r\n'];
  it.each(Object.keys(ways).flatMap((way) => lengths.map((length) => [way, length] as const)))(
    'does not keep a detector from refusing: %s %j',
    async (way, length) => {
      app = await startApp(HELD, ways, { detectors: [role] });
      const answer = await raw(`GET ${way}?role=admin HTTP/1.1\r\nHost: x\r\n${length}\r\n`);
      expect(answer).toMatch(/^HTTP\/1.1 403 /);
      expect(answer).not.toContain('SECRET');
      expect(app.events.map((event) => event.type)).toEqual(['block']);
      expect(app.errors).toEqual([]);
    },
  );

  it.each(Object.keys(ways))('changes nothing for an honest one: %s', async (way) => {
    app = await startApp(HELD, ways, { detectors: [role] });
    const answer = await raw(`GET ${way}?a=1 HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\n`);
    expect(answer).toMatch(/^HTTP\/1.1 200 .*SECRET/s);
    expect(app.events).toEqual([]);
  });

  it('a call refused before the answer keeps its own answer, once', async () => {
    const find: Handler = (req, res) => {
      db.attempt(param(req.url, 'v'));
      res.end('SECRET');
    };
    app = await startApp(BLOCK, { '/q': find }, { detectors: [role] });
    const url = `/q?v=${encodeURIComponent(ATTACK)}`;
    const answer = await raw(`GET ${url} HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\n`);
    expect(answer.match(/HTTP\/1.1 403/g)).toHaveLength(1);
    expect(answer).not.toContain('SECRET');
  });

  it('is still waited for by a handler that reads it', async () => {
    const read: Handler = async (req, res) => void res.end(await readBody(req));
    app = await startApp(HELD, { '/x': read }, { detectors: [role] });
    const post = (body: string) =>
      fetch(`${app.server.url}/x`, { method: 'POST', body }).then((res) => res.status);
    expect([await post('{"role":1}'), await post('{"name":1}')]).toEqual([403, 200]);
  });
});

it('a body that is not in the encoding its header names is still looked at', async () => {
  const read: Handler = async (req, res) => void res.end(await readBody(req));
  app = await startApp(HELD, { '/x': read }, { detectors: [role] });
  for (const encoding of ['gzip', 'br', 'none-of-them']) {
    const headers = { 'content-encoding': encoding };
    const init = { method: 'POST', headers, body: '{"role":1}' };
    expect([encoding, (await fetch(`${app.server.url}/x`, init)).status]).toEqual([encoding, 403]);
  }
});

it('a client that leaves before its body is sent is reported', async () => {
  app = await startApp(HELD, { '/x': () => {} }, { detectors: [role] });
  await raw(
    'POST /x?role=admin HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\n',
    () => seen() > 0,
  );
  await expect.poll(() => app.events.map((event) => event.type)).toEqual(['flag']);
});

it('a client cannot switch a detector off by making it fail', async () => {
  const check = defineDetector({
    id: 'app.fragile',
    on: 'request',
    why: 'reads a parameter without looking whether it is there',
    check: ({ request }) =>
      (request.query.a as string).trim() === 'x' ? { reason: 'x' } : undefined,
  });
  const config = { mode: 'block', rules: { 'app.fragile': 'block' } } as const;
  app = await startApp(config, { '/x': (_req, res) => void res.end() }, { detectors: [check] });
  expect((await app.get('/x?a=y')).status).toBe(200);
  for (let i = 0; i < 25; i++) await app.get('/x');
  expect((await app.get('/x?a=x')).status).toBe(403);
});

describe('code of the application that fails while a block is answered', () => {
  const answers = {
    'a header with a line break': {
      status: 403,
      contentType: 'a/b',
      body: '',
      headers: { a: 'b\nc' },
    },
    'a header name with a space': {
      status: 403,
      contentType: 'a/b',
      body: '',
      headers: { 'a b': '' },
    },
    'a status nobody can send': { status: 99, contentType: 'a/b', body: '' },
    'no status and no type': { body: 'no' } as never,
  };
  it.each(Object.entries(answers))('%s: the default 403 instead', async (_, answer) => {
    app = await startApp(BLOCK, {}, { rules: [refuseBad], blockResponse: () => answer });
    expect((await app.get('/bad')).status).toBe(403);
  });

  it('an `onError` that throws does not reach the request', async () => {
    const onError = () => {
      throw new Error('reporter down');
    };
    const broken = defineDetector({
      id: 'app.b',
      on: 'request',
      why: 'x',
      check: () => 1 as never,
    });
    const routes: Record<string, Handler> = { '/x': (_req, res) => void res.end() };
    app = await startApp(BLOCK, routes, { onError, detectors: [broken] });
    expect((await app.get('/x')).status).toBe(200);
  });

  it('`setHeaders` after a refusal does nothing, like `setHeader`', async () => {
    let thrown: unknown;
    const late: Handler = (req, res) => {
      db.attempt(param(req.url, 'v'));
      try {
        res.setHeaders(new Headers({ a: 'b' }));
      } catch (error) {
        thrown = error;
      }
      res.end();
    };
    app = await startApp(BLOCK, { '/q': late });
    expect((await app.get(`/q?v=${encodeURIComponent(ATTACK)}`)).status).toBe(403);
    expect(thrown).toBeUndefined();
  });
});

it('a request handed on to another server counts once', async () => {
  const limit = { id: 'l', path: '/**', limit: 3, window: '1m' };
  const failures = { id: 'f', path: '/**', limit: 2, window: '1m', count: 'failures' } as const;
  const inner = http.createServer((req, res) => {
    res.statusCode = req.url === '/bad' ? 401 : 200;
    res.end();
  });
  const pass: Handler = (req, res) => void inner.emit('request', req, res);
  const routes = { '/x': pass, '/bad': pass };
  const statuses = async (path: string, count: number) => {
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.push((await app.get(path)).status);
    return out;
  };
  app = await startApp({ mode: 'block', rateLimits: [limit] }, routes);
  expect(await statuses('/x', 4)).toEqual([200, 200, 200, 429]);
  await app.server.close();
  sharedState(VERSION).slots.clear();
  app = await startApp({ mode: 'block', rateLimits: [failures] }, routes);
  expect(await statuses('/bad', 3)).toEqual([401, 401, 429]);
});

describe('installed twice', () => {
  it('says once what the second one asked for and does not get', async () => {
    app = await startApp({ mode: 'monitor', trustProxy: 1 }, {});
    install({ mode: 'monitor', trustProxy: 1 }, { log: false });
    install({}, { log: false });
    expect(app.errors).toEqual([]);
    for (let i = 0; i < 2; i++) install({ mode: 'block', trustProxy: 1 }, { log: false });
    expect(app.errors.map(String)).toEqual([expect.stringMatching(/first .*stays: mode of/)]);
  });

  it('says that the detectors of the second one do not run', async () => {
    const detector = (id: string) =>
      ({ id, on: 'request', why: 'x', check: () => undefined }) as const;
    app = await startApp({}, {}, { detectors: [detector('app.a')] });
    install({}, { log: false, detectors: [detector('app.a')] });
    expect(app.errors).toEqual([]);
    install({}, { log: false, detectors: [detector('app.a'), detector('app.b')] });
    expect(app.errors.map(String)).toEqual([
      expect.stringContaining('detectors of the second one'),
    ]);
  });

  it('does not write the status through a link left at a name known in advance', async () => {
    const folder = fs.mkdtempSync(join(tmpdir(), 'pengesa-life-'));
    const status = join(folder, 's.json');
    fs.writeFileSync(join(folder, 'mine'), 'mine');
    leftLink(join(folder, 'mine'), `${status}.tmp`);
    app = await startApp({}, {}, { status });
    expect(fs.readFileSync(join(folder, 'mine'), 'utf8')).toBe('mine');
    expect(fs.readdirSync(folder).sort()).toEqual(['mine', 's.json', 's.json.tmp']);
  });
});
