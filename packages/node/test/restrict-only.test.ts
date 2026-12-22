import { afterAll, beforeAll, expect, it } from 'vitest';
import { startApp, type TestApp } from './support/app.ts';

let app: TestApp;
beforeAll(async () => {
  const restrict = [{ path: '/admin/**', ips: ['10.0.0.0/8'] }];
  app = await startApp(
    { mode: 'block', restrict },
    { '/admin/users': (_req, res) => void res.end('in'), '/': (_req, res) => void res.end('in') },
  );
});
afterAll(() => app.server.close());

it('keeps other addresses out when `restrict` is all there is in the config', async () => {
  expect((await fetch(`${app.server.url}/admin/users`)).status).toBe(403);
  expect((await fetch(`${app.server.url}/`)).status).toBe(200);
});
