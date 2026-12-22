import { defineDetector } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { ask, type Running, recorder, startApp, versions } from './support/app.ts';

// The application's own detectors where the HTTP server is not hooked: the
// adapter starts the context, and runs those on the request.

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
const record = recorder();
const middleware = pengesa(
  { mode: 'block', rules: { 'app.name-root': 'block', 'app.name-admin': 'block' } },
  {
    log: false,
    sinks: record.sinks,
    onError: record.onError,
    detectors: [onRequest, onQuery],
    hooks: { dispatch: false },
  },
);
const ids = () => record.events.flatMap((event) => event.findings.map((f) => f.ruleId));

describe.each(Object.entries(versions))('%s on Node, detectors', (_name, Hono) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(Hono, middleware);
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

  it('let the rest through', async () => {
    expect(await (await ask(app, 'ann', 'body')).json()).toEqual([{ name: 'ann' }]);
    expect(ids()).toEqual([]);
  });
});
