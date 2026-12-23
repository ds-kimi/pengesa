import { once } from 'node:events';
import http from 'node:http';
import http2, { type ServerHttp2Stream } from 'node:http2';
import net, { type AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import {
  MemoryStore,
  neverFromClient,
  type PengesaConfig,
  sharedState,
  VERSION,
} from '@pengesa/core';
import { afterEach, describe, expect, it } from 'vitest';
import { currentContext, guardJob, setUser, untrusted } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, onBody, settle, users } from './support.ts';

// What holds for an HTTP/1 request, on HTTP/2 and on a socket after its
// handshake: limits, lists, refusals that stay, jobs started from there.

const db = users();
let app: TestApp;
const open: Array<() => void> = [];
afterEach(async () => {
  for (const close of open.splice(0)) close();
  await app.server.close();
  sharedState(VERSION).slots.clear();
  db.ran.length = 0;
});

async function listen(server: net.Server | http2.Http2Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  open.push(() => void server.close());
  return (server.address() as AddressInfo).port;
}

/** Statuses of requests sent one after the other to an HTTP/2 server. */
async function ask(server: http2.Http2Server, paths: string[], body?: string, end = true) {
  const client = http2.connect(`http://127.0.0.1:${await listen(server)}`);
  open.push(() => client.destroy());
  const out: Array<[number, string]> = [];
  for (const path of paths) {
    const stream = client.request({ ':path': path, ':method': body ? 'POST' : 'GET' });
    let status = 0;
    let text = '';
    stream.on('response', (headers) => (status = Number(headers[':status'])));
    stream.on('data', (chunk) => (text += String(chunk)));
    stream.on('error', () => {});
    if (end) stream.end(body);
    else stream.write(body);
    await Promise.race([once(stream, 'close'), once(stream, 'end')]);
    await settle(10);
    out.push([status, text]);
  }
  return out;
}

const thrown: unknown[] = [];
const attempt = (run: () => void) => {
  try {
    run();
  } catch (error) {
    thrown.push(error);
  }
};
/** The two APIs of an HTTP/2 server; `read` waits for the body before it answers. */
function servers(status: number, read = false): Array<[string, http2.Http2Server]> {
  const compat = http2.createServer((req, res) => {
    const answer = () =>
      attempt(() => {
        res.setHeader('x-a', 'b');
        res.statusCode = status;
        res.end('SECRET');
      });
    if (read) onBody(req as unknown as http.IncomingMessage, answer);
    else answer();
  });
  const raw = http2.createServer();
  raw.on('stream', (stream: ServerHttp2Stream) => {
    const answer = () =>
      attempt(() => {
        stream.respond({ ':status': status });
        stream.end('SECRET');
      });
    if (read) stream.on('end', answer).resume();
    else answer();
  });
  return [
    ['compat', compat],
    ['raw', raw],
  ];
}

describe('HTTP/2', () => {
  const role = neverFromClient({ id: 'app.role', routes: ['/**'], fields: ['role'] });
  const held = { mode: 'block', rules: { 'app.role': 'block' } } as const;
  const limit = { id: 'l', path: '/login', limit: 2, window: '1m', count: 'failures' } as const;

  it('counts failed logins', async () => {
    for (const [api, server] of servers(401)) {
      app = await startApp({ mode: 'block', rateLimits: [limit] }, {});
      const got = (await ask(server, Array(4).fill('/login'))).map(([status]) => status);
      expect([api, got]).toEqual([api, [401, 401, 429, 429]]);
      sharedState(VERSION).slots.clear();
      await app.server.close();
    }
  });

  it('refuses with the headers `blockResponse` chose, however they are written', async () => {
    const headers = {
      'Content-Type': 'text/x-own',
      'Cache-Control': 'private',
      Connection: 'close',
    };
    const blockResponse = () => ({ status: 451, contentType: 'text/plain', body: 'no', headers });
    const config: PengesaConfig = { mode: 'block', deny: { ips: ['127.0.0.1'] } };
    for (const [api, server] of servers(200)) {
      app = await startApp(config, {}, { blockResponse });
      expect([api, await ask(server, ['/'])]).toEqual([api, [[451, 'no']]]);
      expect(app.errors).toEqual([]);
      sharedState(VERSION).slots.clear();
      await app.server.close();
    }
  });

  it('counts them for the user the handler named', async () => {
    app = await startApp({ mode: 'block', rateLimits: [{ ...limit, key: 'user' }] }, {});
    const server = http2.createServer(async (_req, res) => {
      await setUser({ id: 'ann' });
      attempt(() => {
        res.statusCode = 401;
        res.end();
      });
    });
    const got = (await ask(server, Array(3).fill('/login'))).map(([status]) => status);
    expect(got).toEqual([401, 401, 429]);
  });

  it.each([
    ['read', true, '/x', '{"role":1}', true],
    ['not read', false, '/x?role=1', 'half', false],
  ])(
    'a detector refuses with a body %s, and the handler does not fail',
    async (_, read, path, body, end) => {
      for (const [api, server] of servers(200, read)) {
        thrown.length = 0;
        app = await startApp(held, {}, { detectors: [role] });
        const [[status, text] = []] = await ask(server, [path], body, end);
        expect([api, status, thrown]).toEqual([api, 403, []]);
        expect(text).not.toContain('SECRET');
        expect(app.events).toHaveLength(1);
        sharedState(VERSION).slots.clear();
        await app.server.close();
      }
    },
  );
});

describe('a handshake', () => {
  const HELLO =
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n';
  const frame = Buffer.concat([
    Buffer.from([0x81, 0x80 | ATTACK.length, 0, 0, 0, 0]),
    Buffer.from(ATTACK),
  ]);

  /** Asks for a WebSocket on `path`, with `first` right behind the request. */
  async function connect(path: string, onSocket: (socket: Duplex) => void, first?: Buffer) {
    const server = http.createServer();
    let upgrades = 0;
    server.on('upgrade', (_req, socket: Duplex, head: Buffer) => {
      upgrades++;
      socket.on('error', () => {});
      socket.write(HELLO);
      onSocket(socket);
      if (head.length) socket.unshift(head);
    });
    const client = net.connect(await listen(server), '127.0.0.1');
    open.push(() => client.destroy());
    let answer = '';
    client.on('data', (chunk) => (answer += String(chunk)));
    const head = `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`;
    client.write(first ? Buffer.concat([Buffer.from(head), first]) : head);
    // With a message behind it the handshake is allowed: a slow machine may need longer.
    if (first) await expect.poll(() => answer, { timeout: 5_000 }).not.toBe('');
    await settle(60);
    return { status: answer.slice(9, 12), upgrades, client };
  }

  it.each<[string, PengesaConfig, string]>([
    ['restrict', { restrict: [{ path: '/admin/**', ips: ['10.0.0.1'] }] }, '403'],
    ['deny.ips', { deny: { ips: ['127.0.0.1'] } }, '403'],
    [
      'a rate limit',
      { rateLimits: [{ id: 'a', path: '/admin/**', limit: 1, window: '1m' }] },
      '429',
    ],
  ])('is refused by %s', async (_, config, status) => {
    app = await startApp({ mode: 'block', ...config }, {});
    if (status === '429') await connect('/admin/ws', () => {});
    const got = await connect('/admin/ws', () => {});
    expect([got.status, got.upgrades]).toEqual([status, 0]);
  });

  const restrict = [{ path: '/admin/**', ips: ['10.0.0.1'] }];

  it('that is allowed loses no message, and each one is checked', async () => {
    app = await startApp({ ...BLOCK, restrict }, {});
    let read = 0;
    const got = await connect(
      '/ws',
      (socket) =>
        void socket.on('data', (data: Buffer) => {
          read += data.length;
          db.attempt(data.subarray(6).toString());
        }),
      frame,
    );
    expect([got.status, read, db.ran]).toEqual(['101', frame.length, []]);
    expect(app.events.map((event) => event.type)).toEqual(['block']);
  });

  it('whose client leaves while a slow store is asked costs nothing', async () => {
    const store = new MemoryStore();
    const slow = Object.assign(Object.create(store) as typeof store, {
      hit: async (...args: Parameters<typeof store.hit>) => {
        await settle(100);
        return store.hit(...args);
      },
    });
    const rateLimits = [{ id: 'w', path: '/ws', limit: 5, window: '1m' }];
    app = await startApp({ mode: 'block', rateLimits }, {}, { store: slow });
    const got = await connect('/ws', () => {});
    (got.client as net.Socket).resetAndDestroy();
    await settle(120);
    expect(got.upgrades).toBe(0);
  });

  // Recent versions of Node give the listener a request whose body can be read.
  it('the body of a handshake is read in its request', async () => {
    app = await startApp(BLOCK, {});
    let read = 0;
    const server = http.createServer();
    server.on('upgrade', (req, socket) => {
      req.on('data', (chunk) => {
        read++;
        db.attempt(String(chunk));
      });
      socket.on('error', () => {});
      setTimeout(() => socket.destroy(), 60);
    });
    const client = net.connect(await listen(server), '127.0.0.1');
    client.on('error', () => {});
    client.resume();
    client.write(
      'POST / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: other\r\n' +
        `Content-Length: ${ATTACK.length}\r\n\r\n`,
    );
    await settle();
    client.write(ATTACK);
    await once(client, 'close');
    expect(db.ran).toEqual([]);
    expect(app.events).toHaveLength(read ? 1 : 0);
  });

  it('a job started by a message checks that message', async () => {
    app = await startApp(BLOCK, {});
    const job = guardJob('message', (data: Buffer) => db.attempt(data.subarray(6).toString()));
    await connect('/ws', (socket) => void socket.on('data', job), frame);
    expect(db.ran).toEqual([]);
    expect(app.events[0]?.request).toMatchObject({ method: 'JOB', path: '/message' });
  });
});

describe('a job started by a job', () => {
  const inner = guardJob('inner', (name: string) => db.find(name));

  it('checks what the first one marked, while that one goes on', async () => {
    app = await startApp(BLOCK, {});
    const outer = guardJob('outer', async (name: string) => {
      untrusted(name);
      await settle(1);
      return inner(name);
    });
    await expect(outer(ATTACK)).rejects.toMatchObject({ code: 'PENGESA_BLOCKED' });
  });

  it('keeps a bounded number of marks when each job starts the next before it ends', async () => {
    app = await startApp(BLOCK, {});
    const kept: number[] = [];
    const last = new Promise<void>((resolve) => {
      const run = (round: number) =>
        guardJob('consumer', async () => {
          untrusted(Array.from({ length: 100 }, (_, i) => `row ${round}-${i}`));
          const context = currentContext();
          kept.push((context?.markedBefore?.length ?? 0) + (context?.inherited?.length ?? 0));
          if (round < 30) void run(round + 1);
          else resolve();
          await settle(5);
          // What the job before marked is still looked for, whatever came before that.
          if (round === 30) expect(context?.markedBefore?.[0]?.value).toBe('row 29-99');
        })();
      void run(1);
    });
    await last;
    expect(Math.max(...kept)).toBe(1000);
  });

  it('checks the values of the request it all began with, three jobs down', async () => {
    const down = (left: number, name: string): Promise<unknown> =>
      guardJob('step', async () => {
        untrusted(`step ${left}`);
        await settle(1);
        return left ? down(left - 1, name) : db.find(name);
      })();
    let outcome: Promise<unknown> | undefined;
    app = await startApp(BLOCK, {
      '/start': (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
        outcome = down(2, name).then(
          () => 'ran',
          (error) => error.code,
        );
        void outcome.then(() => res.writableEnded || res.end());
      },
    });
    await app.get(`/start?name=${encodeURIComponent(ATTACK)}`);
    await expect(outcome).resolves.toBe('PENGESA_BLOCKED');
  });

  it('and not after it, as a queue that starts its next run does', async () => {
    app = await startApp(BLOCK, {});
    const after = new Promise((resolve, reject) => {
      guardJob('first', (name: string) => {
        untrusted(name);
        setImmediate(() => {
          try {
            resolve(inner(name));
          } catch (error) {
            reject(error as Error);
          }
        });
      })(ATTACK);
    });
    await expect(after).resolves.toHaveLength(2);
  });
});
