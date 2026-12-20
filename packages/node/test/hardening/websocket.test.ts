import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import net from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { feedFrames, frameState } from '../../src/context/capture/websocket/frames.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, outcome, settle, users } from './support.ts';

// Round 7, structural gaps F2: a WebSocket message is read on the socket
// after the handshake, outside any request. The handler of each message
// now runs in a context made of the handshake and that message.

const db = users();
let app: TestApp;
let server: http.Server;
let url: string;

const queryOf = (data: unknown) => (JSON.parse(String(data)) as { q: string }).q;

beforeAll(async () => {
  app = await startApp(BLOCK, {});
  server = http.createServer();
  // The compressing server and client inflate every message, small ones included.
  const wss = new WebSocketServer({ server, perMessageDeflate: { threshold: 0 } });
  wss.on('connection', (ws, req) => {
    ws.on('message', (data) => {
      const q = String(data) === 'from-url' ? param(req.url, 'q') : queryOf(data);
      db.attempt(q);
      ws.send('done');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  app.server.close();
});
beforeEach(() => {
  db.ran.length = 0;
  app.events.length = 0;
});

type Message = string | Buffer | [string, { fin: boolean }];

/** Opens a socket, sends each message, waits for one reply per whole message, closes. */
async function talk(path: string, messages: Message[], compress = false) {
  const ws = new WebSocket(`${url}${path}`, { perMessageDeflate: compress && { threshold: 0 } });
  let got = 0;
  ws.on('message', () => got++);
  await once(ws, 'open');
  for (const message of messages) {
    if (Array.isArray(message)) ws.send(message[0], message[1]);
    else ws.send(message, { binary: Buffer.isBuffer(message) });
  }
  const replies = messages.filter((m) => !Array.isArray(m) || m[1].fin).length;
  while (got < replies) await settle(5);
  ws.close();
  await once(ws, 'close');
  await settle();
}

const json = (q: string, pad = '') => JSON.stringify(pad ? { pad, q } : { q });

describe('round 7: WebSocket messages', () => {
  it('prod-x-119 audit repro: a message handler inlines a field of the message', async () => {
    await talk('/live', [json(ATTACK)]);
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
    await talk('/live', [json('ann'), json('bob')]);
    expect(db.ran).toHaveLength(2);
  });

  it('prod-x-120 a value only in the upgrade URL, used from a message handler', async () => {
    await talk(`/live?q=${encodeURIComponent(ATTACK)}`, ['from-url']);
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });

  it('prod-x-121 fragmented, binary and large messages, and a clean one after an attack', async () => {
    const [head, tail] = [json(ATTACK).slice(0, 8), json(ATTACK).slice(8)];
    await talk('/live', [
      [head, { fin: false }],
      [tail, { fin: true }],
    ]);
    await talk('/live', [Buffer.from(json(ATTACK))]);
    await talk('/live', [json(ATTACK, 'a'.repeat(200_000))]);
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
    await talk('/live', [json(ATTACK), json('ann')]);
    expect(db.ran).toEqual(["SELECT name FROM users WHERE name = 'ann'"]);
  });

  it('prod-x-122 compressed messages are not inflated: the attempt is reported untracked', async () => {
    await talk('/live', [json(ATTACK)], true);
    expect(outcome(db.ran.length > 0, app.events)).toBe('flagged');
    expect(app.events.map((event) => event.findings[0]?.ruleId)).toContain('input.untracked');
  });

  it('prod-x-123 another protocol: socket listeners keep the handshake context', async () => {
    const raw = http.createServer();
    raw.on('upgrade', (req, socket) => {
      socket.once('data', () => {
        db.attempt(param(req.url, 'q'));
        socket.end();
      });
    });
    await new Promise<void>((resolve) => raw.listen(0, '127.0.0.1', resolve));
    const client = net.connect((raw.address() as AddressInfo).port, '127.0.0.1');
    client.write(
      `GET /?q=${encodeURIComponent(ATTACK)} HTTP/1.1\r\nHost: x\r\n` +
        'Connection: Upgrade\r\nUpgrade: custom\r\n\r\n',
    );
    // Sent after the handshake, so it reaches the socket's own `data` event.
    await settle();
    client.write('hello');
    client.resume();
    await once(client, 'close');
    raw.close();
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });
});

describe('frame reader', () => {
  /** A masked client frame, as RFC 6455 lays it out. */
  const frame = (opcode: number, text: string, fin = true, rsv1 = false) => {
    const payload = Buffer.from(text);
    const mask = Buffer.from([1, 2, 3, 4]);
    const head = Buffer.from([(fin ? 0x80 : 0) | (rsv1 ? 0x40 : 0) | opcode, 0x80 | 126, 0, 0]);
    head.writeUInt16BE(payload.length, 2);
    return Buffer.concat([head, mask, payload.map((byte, i) => byte ^ (mask[i & 3] as number))]);
  };

  it('reads a message split one byte per read, around a ping', () => {
    const wire = Buffer.concat([frame(1, "x'", false), frame(9, 'ping'), frame(0, ' OR 1=1')]);
    const state = frameState();
    const texts: string[] = [];
    for (const byte of wire) {
      const out = feedFrames(state, Buffer.from([byte]), 1024);
      texts.push(...out.messages.map((m) => m.data.toString()));
      expect(out.incomplete).toBe(false);
    }
    expect(texts).toEqual(["x' OR 1=1"]);
    const out = feedFrames(state, Buffer.concat([frame(1, 'a', false), frame(0, 'b')]), 1024);
    expect(out.messages.map((m) => m.data.toString())).toEqual(['ab']);
  });

  it('reports a cut, compressed or broken stream as incomplete', () => {
    expect(feedFrames(frameState(), frame(1, 'abcdef'), 3).incomplete).toBe(true);
    expect(feedFrames(frameState(), frame(1, 'abc', true, true), 99).incomplete).toBe(true);
    expect(feedFrames(frameState(), frame(0, 'abc'), 99).incomplete).toBe(true);
  });
});
