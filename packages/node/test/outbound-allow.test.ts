import http from 'node:http';
import https from 'node:https';
import net, { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isBlockedError } from '../src/index.ts';
import { seenHosts } from '../src/sinks/outbound/allowed.ts';
import { startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const service = http.createServer((_req, res) => res.end('OK'));
let port: number;
let connections = 0;
service.on('connection', () => connections++);
let app: TestApp;

function outcome(run: () => Promise<unknown>): Handler {
  return async (_req, res) => {
    try {
      await run();
      res.end('opened');
    } catch (error) {
      const cause = (error as { cause?: unknown }).cause;
      res.end(isBlockedError(error) || isBlockedError(cause) ? 'refused' : 'failed');
    }
  };
}

function get(client: typeof http | typeof https, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    client.get(url, (res) => res.resume().on('end', resolve)).on('error', reject);
  });
}

function connect(host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, host, () => resolve(void socket.end()));
    socket.on('error', reject);
  });
}

beforeAll(async () => {
  await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve));
  port = (service.address() as AddressInfo).port;
  app = await startApp(
    { mode: 'block', outbound: { allow: [`localhost:${port}`] } },
    {
      '/http-listed': outcome(() => get(http, `http://localhost:${port}/`)),
      '/no-name': outcome(() => connect('')),
      '/http': outcome(() => get(http, `http://127.0.0.1:${port}/`)),
      '/https': outcome(() => get(https, `https://127.0.0.1:${port}/`)),
      '/fetch': outcome(() => fetch(`http://127.0.0.1:${port}/`)),
      '/fetch-port': outcome(() => fetch(`http://localhost:${port + 1}/`)),
      '/net': outcome(() => connect('127.0.0.1')),
    },
  );
});

afterAll(() => {
  app?.server.close();
  service.close();
});

describe('outbound.allow on Node, block mode', () => {
  // An empty name is this machine, as Node reads it.
  it.each(['/http-listed', '/no-name'])('lets a listed host through (%s)', async (path) => {
    expect(await (await app.get(path)).text()).toBe('opened');
  });

  it.each(['/http', '/https', '/fetch', '/net', '/fetch-port'])(
    'refuses an unlisted host before connecting (%s)',
    async (path) => {
      const before = app.events.length;
      const opened = connections;
      // A block at a sink answers the request 403 itself.
      expect((await app.get(path)).status).toBe(403);
      expect(app.events.slice(before)).toMatchObject([
        { type: 'block', findings: [{ ruleId: 'outbound.deny', level: 'stable' }] },
      ]);
      expect(connections).toBe(opened);
    },
  );

  it('keeps the hosts it saw for doctor', () => {
    expect([...seenHosts()]).toEqual(expect.arrayContaining([`127.0.0.1:${port}`]));
  });
});
