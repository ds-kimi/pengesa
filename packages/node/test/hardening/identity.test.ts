import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo, Server } from 'node:net';
import { sharedState, VERSION } from '@pengesa/core';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { currentContext, setTenant, setUser } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { BLOCK } from './support.ts';

let app: TestApp;
let other: Server | undefined;
afterEach(async () => {
  other?.close();
  other = undefined;
  await app.server.close();
  sharedState(VERSION).slots.clear();
});

async function listen(server: Server): Promise<string> {
  other = server;
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('who is calling', () => {
  async function talk(onMessage: (text: string) => void, onOpen: () => void): Promise<void> {
    app = await startApp(BLOCK, {});
    const server = http.createServer();
    new WebSocketServer({ server }).on('connection', (ws) => {
      onOpen();
      ws.on('message', (data) => {
        onMessage(String(data));
        ws.send('done');
      });
    });
    const ws = new WebSocket(`ws://${await listen(server)}`);
    await once(ws, 'open');
    for (const text of ['login', 'work']) {
      ws.send(text);
      await once(ws, 'message');
    }
    ws.close();
  }
  const seen = () => [currentContext()?.tenant, currentContext()?.user?.id];
  const name = () => {
    setTenant('acme');
    void setUser({ id: 'ann' });
  };

  it('holds for the messages of a socket, named at the handshake', async () => {
    const got: unknown[] = [];
    await talk(() => got.push(seen()), name);
    expect(got).toEqual([
      ['acme', 'ann'],
      ['acme', 'ann'],
    ]);
  });

  it('holds for the messages after the one that logs in', async () => {
    const got: unknown[] = [];
    await talk(
      (text) => (text === 'login' ? name() : got.push(seen())),
      () => {},
    );
    expect(got).toEqual([['acme', 'ann']]);
  });

  it('an id that cannot be used is reported once; a bigint is one', async () => {
    const got: unknown[] = [];
    app = await startApp(BLOCK, {
      '/x': async (_req, res) => {
        for (const id of [undefined, { toString: () => '7' }, 7n] as never[]) {
          setTenant(id);
          await setUser({ id });
          got.push(seen());
        }
        res.end();
      },
    });
    for (let i = 0; i < 2; i++) await app.get('/x');
    const none = [undefined, undefined];
    expect(got).toEqual([none, none, ['7', '7'], none, none, ['7', '7']]);
    expect(app.errors.map(String)).toEqual([
      expect.stringContaining('setTenant was given undefined'),
      expect.stringContaining('setUser was given object'),
    ]);
  });
});
