import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { ATTACK, ask, type Running, recorder, startApp, versions } from './support/app.ts';

// With dispatch left alone the middleware does the work: request layer,
// context for the sinks, and the 403.

const record = recorder();
const middleware = pengesa(
  {
    mode: 'block',
    rules: { 'sqli.sink': 'block', 'probe.dotenv': 'block' },
    restrict: [{ path: '/shop/staff/**', ips: ['10.0.0.0/8'] }],
  },
  { log: false, sinks: record.sinks, onError: record.onError, hooks: { dispatch: false } },
);

describe.each(Object.entries(versions))('%s, dispatch not hooked', (_name, make) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(make, middleware);
  });
  afterAll(() => app.close());

  it.each(['query', 'body'] as const)('blocks an injection in the %s', async (via) => {
    app.ran.length = 0;
    expect((await ask(app, ATTACK, via)).status).toBe(403);
    expect(app.ran).toEqual([]);
  });

  it('serves benign input', async () => {
    expect(await (await ask(app, '50% off', 'body')).json()).toEqual([]);
  });

  it('runs the request layer itself', async () => {
    expect((await fetch(`${app.url}/.env`)).status).toBe(403);
  });

  it('checks the whole path of a request when it is mounted under one', async () => {
    const mounted = make();
    mounted.use('/shop', middleware);
    mounted.get('/shop/staff/x', (_req, res) => void res.json('in'));
    const server = mounted.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    expect((await fetch(`http://127.0.0.1:${port}/shop/staff/x`)).status).toBe(403);
    server.close();
  });
});
