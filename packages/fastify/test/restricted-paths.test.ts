import { once } from 'node:events';
import net from 'node:net';
import { expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { recorder, versions } from './support/app.ts';

const record = recorder();
const plugin = pengesa(
  { mode: 'block', restrict: [{ path: '/admin/**', ips: ['10.0.0.0/8'] }] },
  { log: false, sinks: record.sinks, onError: record.onError },
);

// The router of version 4 does not look at the first character of the target.
it.each(Object.entries(versions))('%s: `restrict` holds for `GET *admin/x`', async (_, make) => {
  const app = make({});
  await app.register(plugin as never);
  let served = 0;
  app.get('/admin/x', async () => {
    served++;
    return 'SECRET';
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  for (const target of ['/admin/x', '*admin/x', '*admin/x?a=1']) {
    const socket = net.connect(Number(new URL(url).port), '127.0.0.1');
    let answer = '';
    socket.on('data', (chunk) => (answer += String(chunk)));
    socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    await once(socket, 'close');
    expect([target, answer.slice(9, 12)]).toEqual([target, '403']);
  }
  expect(served).toBe(0);
  await app.close();
});
