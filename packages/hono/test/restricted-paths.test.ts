import { once } from 'node:events';
import net, { type AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { recorder, versions } from './support/app.ts';

// An address that Hono, which reads it with `new URL()`, takes for another
// one than a server that joins repeated slashes first.

const record = recorder();
const middleware = pengesa(
  { mode: 'block', restrict: [{ path: '/api/admin/**', ips: ['10.0.0.0/8'] }] },
  { log: false, sinks: record.sinks, onError: record.onError },
);

it.each(Object.entries(versions))('%s: `restrict` holds however the path climbs', async (_, H) => {
  const app = new H();
  let served = 0;
  app.use(middleware);
  app.get('/api/admin/x', (c) => {
    served++;
    return c.text('SECRET');
  });
  app.get('/open', (c) => c.text('open'));
  const server = await new Promise<ReturnType<typeof serve>>((resolve) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s));
  });
  const ask = async (path: string) => {
    const socket = net.connect((server.address() as AddressInfo).port, '127.0.0.1');
    let answer = '';
    socket.on('data', (chunk) => (answer += String(chunk)));
    socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    await once(socket, 'close');
    return Number(answer.slice(9, 12));
  };
  const paths = ['/api/admin/x', '/api//../admin/x', '/api//%2e%2e/admin/x', '//../api/admin/x'];
  for (const path of paths) expect([path, await ask(path)]).toEqual([path, 403]);
  expect([served, await ask('/x/../open')]).toEqual([0, 200]);
  server.close();
});
