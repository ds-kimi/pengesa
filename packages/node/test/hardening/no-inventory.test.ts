import { afterAll, beforeAll, expect, it } from 'vitest';
import { routeList } from '../../src/runtime/routes/record.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { readBody } from '../support/server.ts';
import { post, settle } from './support.ts';

let app: TestApp;
beforeAll(async () => {
  app = await startApp({}, { '/x': async (req, res) => void res.end(await readBody(req)) });
});
afterAll(() => app.server.close());

// In production no status file is written, and a client that sends keys of
// a megabyte filled the memory of the server with an inventory nobody reads.
it('keeps no routes where no status file is written', async () => {
  await post(`${app.server.url}/x`, JSON.stringify({ [`${'k'.repeat(1000)}`]: 1 }));
  await settle();
  expect(routeList()).toEqual([]);
});
