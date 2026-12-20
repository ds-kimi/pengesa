import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import {
  ATTACK,
  ask,
  type Running,
  recorder,
  sinkEvent,
  startApp,
  versions,
} from './support/app.ts';

// Block mode with dispatch hooked: the request layer and the context come
// from the HTTP server; the middleware settles sink blocks.

const record = recorder();
const middleware = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block', 'probe.dotenv': 'block' } },
  { log: false, sinks: record.sinks, onError: record.onError },
);

describe.each(Object.entries(versions))('%s, block mode', (_name, make) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(make, middleware);
  });
  afterAll(() => app.close());
  beforeEach(() => {
    record.events.length = 0;
    app.ran.length = 0;
    app.crashes.length = 0;
  });

  it.each(['query', 'body'] as const)(
    'blocks an injection in the %s inside a handler',
    async (via) => {
      const res = await ask(app, ATTACK, via);
      expect(res.status).toBe(403);
      expect(app.ran).toEqual([]);
      expect(app.crashes).toEqual([]);
      expect(sinkEvent(record.events)).toMatchObject({
        type: 'block',
        findings: [{ ruleId: 'sqli.sink', source: via, key: 'name' }],
      });
    },
  );

  it.each(['query', 'body'] as const)('serves benign input in the %s', async (via) => {
    const res = await ask(app, 'ann', via);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ name: 'ann' }]);
    expect(sinkEvent(record.events)).toBeUndefined();
  });

  it('answers a scanner probe at the request layer', async () => {
    expect((await fetch(`${app.url}/.env`)).status).toBe(403);
    expect(record.events[0]?.findings[0]?.ruleId).toMatch(/^probe\./);
  });
});
