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
// from the HTTP server, and the middleware only passes requests on.

const record = recorder();
const middleware = pengesa(
  {
    mode: 'block',
    rules: { 'sqli.sink': 'block', 'ssrf.sink': 'block', 'probe.dotenv': 'block' },
  },
  { log: false, sinks: record.sinks, onError: record.onError },
);

describe.each(Object.entries(versions))('%s on Node, block mode', (_name, Hono) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(Hono, middleware);
  });
  afterAll(() => app.close());
  beforeEach(() => {
    record.events.length = 0;
    app.ran.length = 0;
  });

  it.each(['query', 'body'] as const)(
    'blocks an injection in the %s: 403, query not run',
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
    for (const name of ['ann', 'DROP TABLE users; -- or 1=1']) {
      expect((await ask(app, name, via)).status).toBe(200);
    }
    expect(await (await ask(app, 'ann', via)).json()).toEqual([{ name: 'ann' }]);
    expect(sinkEvent(record.events)).toBeUndefined();
  });

  it('answers a scanner probe at the request layer, once', async () => {
    expect((await fetch(`${app.url}/.env`)).status).toBe(403);
    expect(record.events).toHaveLength(1);
    expect(record.events[0]?.findings[0]?.ruleId).toBe('probe.dotenv');
  });

  it('refuses an outbound call to loopback that the query named, at connect level', async () => {
    const target = 'http://127.0.0.1:6379/';
    const res = await fetch(`${app.url}/preview?url=${encodeURIComponent(target)}`);
    expect(res.status).toBe(403);
    expect(record.events.some((e) => e.findings.some((f) => f.ruleId === 'ssrf.sink'))).toBe(true);
  });
});
