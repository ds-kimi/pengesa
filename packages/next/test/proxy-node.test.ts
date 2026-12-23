import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { register, withPengesa } from '../src/index.ts';

// `proxy.ts` on a Node server, as Next 16 runs it: inside the request that
// dispatch has already inspected, with the configuration of `register()`.

const errors: unknown[] = [];
const shared = { mode: 'block' as const };
const restrict = [{ path: '/admin/**', ips: ['10.0.0.0/8'] }];
const proxies = {
  '/same': withPengesa(() => new Response('ok'), shared),
  '/other': withPengesa(() => new Response('ok'), { ...shared, restrict }),
};
const server = createServer(async (req, res) => {
  const proxy = proxies[req.url as keyof typeof proxies];
  const answer = (await proxy(new Request(`http://app.test${req.url}`))) as Response;
  res.end(await answer.text());
});
let url: string;

beforeAll(async () => {
  register(shared, { log: false, sinks: [], onError: (error) => void errors.push(error) });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

it('says once that a setting only the proxy was given is not in use', async () => {
  const ask = async (path: string) => (await fetch(url + path)).text();
  expect(await ask('/same')).toBe('ok');
  expect(errors).toEqual([]);
  expect([await ask('/other'), await ask('/other')]).toEqual(['ok', 'ok']);
  expect(errors.map(String)).toEqual([expect.stringMatching(/restrict of the second one/)]);
});
