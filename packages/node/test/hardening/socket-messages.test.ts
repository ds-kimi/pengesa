import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { bodyValues, sharedState, VERSION } from '@pengesa/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket, { type ServerOptions, WebSocketServer } from 'ws';
import { startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, settle, users } from './support.ts';

// Messages as libraries on top of a WebSocket write them, and as `ws` hands them over.

const db = users();
let app: TestApp;
let server: http.Server;
afterEach(async () => {
  server.close();
  await app.server.close();
  sharedState(VERSION).slots.clear();
  db.ran.length = 0;
});

/** The types of `ws` do not name this one yet. */
type Options = ServerOptions & { allowSynchronousEvents?: boolean };

/** Serves `onMessage`, and connects a client to it. */
async function connect(options: Options, onMessage: (data: Buffer, binary: boolean) => void) {
  app = await startApp(BLOCK, {});
  server = http.createServer();
  const sockets = new WebSocketServer({ ...options, server });
  sockets.on('connection', (ws) => ws.on('message', onMessage));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const client = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}`, {
    perMessageDeflate: false,
  });
  await once(client, 'open');
  return client;
}

/** As the parser of Socket.IO does: an event with buffers waits for the last of them. */
function socketIo(done: () => void) {
  let left = 0;
  let event = '';
  return (data: Buffer, binary: boolean) => {
    if (binary) left--;
    else if (!String(data).startsWith('4')) return;
    else {
      event = String(data);
      left = Number(/^45(\d+)-/.exec(event)?.[1] ?? 0);
    }
    if (left) return;
    const [, args] = JSON.parse(event.slice(event.indexOf('['))) as [string, { q: string }];
    db.attempt(args.q);
    done();
  };
}

const numbers = Array.from({ length: 2_100 }, (_, i) => i * 7);

describe('a Socket.IO event', () => {
  // The time a request may take has its tests in `padded-body.test.ts`: a busy machine must not reach it here.
  beforeEach(() => void vi.spyOn(performance, 'now').mockReturnValue(1));
  afterEach(() => vi.restoreAllMocks());

  const holder = { _placeholder: true };
  it.each([
    ['alone', `42${JSON.stringify(['find', { q: ATTACK }])}`, 0],
    ['with an answer to give', `42/admin,7${JSON.stringify(['find', { q: ATTACK }])}`, 0],
    ['behind 2,100 numbers', `42${JSON.stringify(['find', { pad: numbers, q: ATTACK }])}`, 0],
    ['with buffers', `452-${JSON.stringify(['find', { q: ATTACK }, holder, holder])}`, 2],
  ])('%s', async (_, text, buffers) => {
    let handled = 0;
    const client = await connect(
      {},
      socketIo(() => handled++),
    );
    client.send(text);
    for (let i = 0; i < buffers; i++) {
      // Each in a read of its own.
      await settle();
      // An engine.io client may answer a ping between them.
      client.send('3');
      client.send(Buffer.from([1, 2, 255]));
    }
    client.send(`42${JSON.stringify(['find', { q: 'ann' }])}`);
    while (handled < 2) await settle(5);
    client.terminate();
    expect(db.ran).toEqual(["SELECT name FROM users WHERE name = 'ann'"]);
    expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['sqli.sink']);
  });
});

it.each([true, false])(
  'a message read while `ws` is busy with the ones before, allowSynchronousEvents: %s',
  async (allowSynchronousEvents) => {
    let handled = 0;
    const client = await connect({ allowSynchronousEvents }, (data) => {
      const until = performance.now() + 1;
      while (performance.now() < until);
      db.attempt((JSON.parse(String(data)) as { q: string }).q);
      handled++;
    });
    for (let i = 0; i < 100; i++) client.send(JSON.stringify({ q: 'ann' }));
    while (!handled) await settle(1);
    client.send(JSON.stringify({ q: ATTACK }));
    while (handled < 101) await settle(5);
    client.terminate();
    expect(db.ran).toHaveLength(100);
  },
);

describe('the values inside a packet', () => {
  const event = JSON.stringify(['find', { q: ATTACK }]);
  it.each([
    ['a namespace with a bracket', `42/a[b,${event}`],
    ['the second packet of a payload', `42["a"]\u001e42${event}`],
    ['the second packet of an engine.io 3 payload', `7:42["a"]${event.length + 2}:42${event}`],
    ['SignalR', `{"type":6}\u001e{"arguments":[${event}]}\u001e`],
    ['STOMP', `SEND\ndestination:/find\n\n${event}\u0000`],
    ['a name in front', `find:${event}`],
  ])('%s', (_, text) => {
    expect(bodyValues(text, 'text/plain').map(({ value }) => value)).toContain(ATTACK);
  });
});
