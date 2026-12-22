import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, expect, it } from 'vitest';
import { install, setTenant, setUser } from '../src/index.ts';
import { state } from '../src/runtime/runtime.ts';

install({ tenant: { column: 'org' } }, { log: false, sinks: [] });
const server = createServer(async (_req, res) => {
  setTenant('t1');
  await setUser({ id: 7 });
  res.end();
});
afterAll(() => void server.close());

it('counts who was named in a request, and not outside one', async () => {
  setTenant('t0');
  await setUser({ id: 1 });
  expect(state().counters.get('user.named')).toBeUndefined();
  await new Promise<void>((done) => server.listen(0, done));
  await fetch(`http://localhost:${(server.address() as AddressInfo).port}/`);
  expect(state().counters.get('user.named')).toBe(1);
  expect(state().counters.get('tenant.named')).toBe(1);
});
