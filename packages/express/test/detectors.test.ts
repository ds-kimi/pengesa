import { defineDetector } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { ask, type Running, recorder, startApp, versions } from './support/app.ts';

// The application's own detectors, passed to the adapter as an option.

const onRequest = defineDetector({
  id: 'app.name-root',
  on: 'request',
  routes: ['POST /users'],
  why: 'root is not a user to look up',
  check: ({ request }) =>
    (request.body as { name?: unknown }).name === 'root' ? { reason: 'root asked for' } : undefined,
});
const onQuery = defineDetector({
  id: 'app.name-admin',
  on: 'sql',
  routes: ['/users'],
  why: 'admin is not a user to look up',
  check: ({ call }) => (call.text.includes("'admin'") ? { reason: 'admin read' } : undefined),
});
const onSegment = defineDetector({
  id: 'app.names-of-one',
  on: 'sql',
  routes: ['GET /users/:id/names'],
  why: 'nobody reads the names of user 1',
  check: ({ request }) =>
    Number.parseInt(request?.params.id ?? '', 10) === 1 ? { reason: 'user 1 read' } : undefined,
});
const record = recorder();
const middleware = pengesa(
  {
    mode: 'block',
    rules: { 'app.name-root': 'block', 'app.name-admin': 'block', 'app.names-of-one': 'block' },
  },
  {
    log: false,
    sinks: record.sinks,
    onError: record.onError,
    detectors: [onRequest, onQuery, onSegment],
  },
);
const ids = () => record.events.flatMap((event) => event.findings.map((f) => f.ruleId));

describe.each(Object.entries(versions))('%s, detectors', (_name, make) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(make, middleware);
  });
  afterAll(() => app.close());
  beforeEach(() => {
    record.events.length = 0;
    app.ran.length = 0;
  });

  it('refuse a request by its body', async () => {
    expect((await ask(app, 'root', 'body')).status).toBe(403);
    expect(ids()).toEqual(['app.name-root']);
    expect(app.ran).toEqual([]);
  });

  it.each(['query', 'body'] as const)('refuse a query reached from the %s', async (via) => {
    expect((await ask(app, 'admin', via)).status).toBe(403);
    expect(ids()).toEqual(['app.name-admin']);
    expect(app.ran).toEqual([]);
  });

  it.each(['1', '1%2Fx', '1%5Cx'])(
    'know their route when its id is sent as %s (prod-x-138)',
    async (id) => {
      expect((await fetch(`${app.url}/users/${id}/names`)).status).toBe(403);
      expect(ids()).toEqual(['app.names-of-one']);
      expect(await (await fetch(`${app.url}/users/0%2Fx/names`)).json()).toEqual([{ name: 'ann' }]);
    },
  );

  it('let the rest through', async () => {
    expect(await (await ask(app, 'ann', 'body')).json()).toEqual([{ name: 'ann' }]);
    expect(ids()).toEqual([]);
  });
});
