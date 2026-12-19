import { once } from 'node:events';
import http from 'node:http';
import http2 from 'node:http2';
import type { AddressInfo } from 'node:net';
import net from 'node:net';
import { finished, pipeline, Writable } from 'node:stream';
import { Worker } from 'node:worker_threads';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';
import { ATTACK, BLOCK, onBody, outcome, post, settle, users } from './support.ts';

// Round 5, against the request context: every way a handler can reach the
// query from code that Node runs outside the request's own call chain.

const db = users();
let app: TestApp;
const nameOf = (body: Buffer) => (JSON.parse(body.toString()) as { name: string }).name;
const attempt = (name: string) => {
  try {
    db.find(name);
  } catch {
    // Blocked: the query did not run.
  }
};
const startup = Promise.resolve();
const sinkStream = () => new Writable({ write: (_c, _e, cb) => cb() });

const routes: Record<string, Handler> = {
  '/end': (req, res) => onBody(req, (body) => (attempt(nameOf(body)), res.end('ok'))),
  '/data': (req, res) => {
    req.on('data', (chunk: Buffer) => attempt(nameOf(chunk)));
    req.on('end', () => res.end('ok'));
  },
  '/pipeline': (req, res) => {
    pipeline(req, sinkStream(), () => (attempt(param(req.url, 'name')), res.end('ok')));
  },
  '/finished': (req, res) => {
    finished(req, () => (attempt(param(req.url, 'name')), res.end('ok')));
    req.resume();
  },
  '/finish': (req, res) => {
    res.on('finish', () => attempt(param(req.url, 'name')));
    res.end('ok');
  },
  '/close': (req, res) => {
    res.on('close', () => attempt(param(req.url, 'name')));
    res.end('ok');
  },
  '/once': async (req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    await once(req, 'end');
    attempt(nameOf(Buffer.concat(chunks)));
    res.end('ok');
  },
  '/microtask': (req, res) => {
    onBody(req, (body) => queueMicrotask(() => (attempt(nameOf(body)), res.end('ok'))));
  },
  '/startup-promise': (req, res) => {
    void startup.then(() => (attempt(param(req.url, 'name')), res.end('ok')));
  },
  '/readable': (req, res) => {
    const chunks: Buffer[] = [];
    req.on('readable', () => {
      for (let chunk = req.read(); chunk !== null; chunk = req.read()) chunks.push(chunk as Buffer);
    });
    req.on('end', () => (attempt(nameOf(Buffer.concat(chunks))), res.end('ok')));
  },
  '/worker': (req, res) => {
    const source = `
      const { workerData, parentPort } = require('node:worker_threads');
      const out = require('node:child_process').execSync('echo ' + workerData).toString();
      parentPort.postMessage(out);`;
    const worker = new Worker(source, { eval: true, workerData: param(req.url, 'v') });
    worker.once('message', (out: string) => res.end(out));
    worker.once('error', (error) => res.end(`error: ${String(error)}`));
  },
};

async function send(path: string, name = ATTACK): Promise<void> {
  if (['/pipeline', '/finished', '/finish', '/close', '/startup-promise'].includes(path)) {
    await post(`${app.server.url}${path}?name=${encodeURIComponent(name)}`, '{}');
  } else await post(`${app.server.url}${path}`, JSON.stringify({ name }));
  await settle();
}

beforeAll(async () => {
  app = await startApp(BLOCK, routes);
});
afterAll(() => app.server.close());
beforeEach(() => {
  db.ran.length = 0;
  app.events.length = 0;
});

describe('round 5: request context', () => {
  it.each([
    ['prod-x-001', '/end', 'query run from the `end` listener of the request'],
    ['prod-x-002', '/data', 'query run from a `data` listener'],
    ['prod-x-003', '/pipeline', 'query run from the callback of `stream.pipeline`'],
    ['prod-x-004', '/finished', 'query run from the callback of `stream.finished`'],
    ['prod-x-005', '/finish', 'query run when the response finishes'],
    ['prod-x-006', '/close', 'query run when the response closes'],
    ['prod-x-007', '/once', 'body awaited with `events.once`'],
    ['prod-x-008', '/microtask', 'microtask queued from the `end` listener'],
    ['prod-x-009', '/startup-promise', '`then` on a promise made at startup'],
    ['prod-x-010', '/readable', 'body read with `readable` and `read()`'],
  ])('%s %s: %s', async (_id, path) => {
    await send(path);
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
    await send(path, 'ann');
    expect(db.ran).toHaveLength(1);
  });

  it('prod-x-011 keep-alive: the second request on a socket is judged by its own values', async () => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const ask = (name: string) =>
      new Promise<void>((resolve) => {
        const req = http.request(
          `${app.server.url}/end`,
          { method: 'POST', agent, headers: { 'content-type': 'application/json' } },
          (res) => res.resume().on('end', resolve),
        );
        req.end(JSON.stringify({ name }));
      });
    await ask('ann');
    await ask(ATTACK);
    agent.destroy();
    expect(db.ran).toEqual(["SELECT name FROM users WHERE name = 'ann'"]);
  });

  it('prod-x-012 HTTP/2: a request to an `http2` server', async () => {
    const server = http2.createServer((req, res) => {
      attempt(param(req.url, 'name'));
      res.end('ok');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const client = http2.connect(`http://127.0.0.1:${port}`);
    const stream = client.request({ ':path': `/?name=${encodeURIComponent(ATTACK)}` });
    stream.resume();
    await once(stream, 'close');
    client.close();
    server.close();
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });

  it('prod-x-013 HTTP/2: value in a body, which has no Content-Length', async () => {
    const server = http2.createServer((req, res) => {
      onBody(req as unknown as http.IncomingMessage, (body) => {
        attempt(nameOf(body));
        res.end('ok');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const client = http2.connect(`http://127.0.0.1:${port}`);
    const stream = client.request({ ':path': '/', ':method': 'POST' });
    stream.end(JSON.stringify({ name: ATTACK }));
    stream.resume();
    await once(stream, 'close');
    client.close();
    server.close();
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });

  it('prod-x-014 WebSocket handshake: query run from the `upgrade` listener', async () => {
    const server = http.createServer();
    server.on('upgrade', (req, socket) => {
      attempt(param(req.url, 'name'));
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const socket = net.connect(port, '127.0.0.1');
    socket.write(
      `GET /?name=${encodeURIComponent(ATTACK)} HTTP/1.1\r\nHost: x\r\n` +
        'Connection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    );
    socket.resume();
    await once(socket, 'close');
    server.close();
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });

  it('prod-x-015 `Expect: 100-continue` on a server with a `checkContinue` listener', async () => {
    const server = http.createServer();
    server.on('checkContinue', (req, res) => {
      attempt(param(req.url, 'name'));
      res.end('ok');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const req = http.request({
      port,
      host: '127.0.0.1',
      method: 'POST',
      path: `/?name=${encodeURIComponent(ATTACK)}`,
      headers: { expect: '100-continue' },
    });
    req.end('x');
    const [res] = (await once(req, 'response')) as [http.IncomingMessage];
    res.resume();
    server.close();
    server.closeAllConnections();
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });

  // docs/limits.md, "Where the request is lost": a worker is another
  // JavaScript realm, with its own copy of every builtin and no context.
  it('prod-x-016 documented limit: a command run in a worker thread', async () => {
    const res = await app.get(`/worker?v=${encodeURIComponent('a; echo INJECTED')}`);
    expect(await res.text()).toContain('INJECTED');
  });
});
