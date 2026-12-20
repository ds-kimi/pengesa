import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startApp, type TestApp } from './support/app.ts';

const service = http.createServer((_req, res) => res.end('OK'));
let port: number;
let app: TestApp;

beforeAll(async () => {
  await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve));
  port = (service.address() as AddressInfo).port;
  app = await startApp(
    { outbound: { allow: ['*.example.com'] } },
    {
      '/call': async (_req, res) => {
        const first = await (await fetch(`http://127.0.0.1:${port}/`)).text();
        const second = await (await fetch(`http://127.0.0.1:${port}/`)).text();
        res.end(first + second);
      },
    },
  );
});

afterAll(() => {
  app?.server.close();
  service.close();
});

it('reports an unlisted host once per request and lets it through in monitor mode', async () => {
  expect(await (await app.get('/call')).text()).toBe('OKOK');
  const found = app.events.filter((event) => event.findings[0]?.ruleId === 'outbound.deny');
  expect(found).toMatchObject([{ type: 'flag' }]);
  expect(found[0]?.findings[0]?.reason).toContain(`127.0.0.1:${port}`);
});
