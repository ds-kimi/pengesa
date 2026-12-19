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
// from the HTTP server, and the plugin only keeps the context through body parsing.

const record = recorder();
const plugin = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block', 'probe.dotenv': 'block' } },
  { log: false, sinks: record.sinks, onError: record.onError },
);

describe.each(Object.entries(versions))('%s, block mode', (_name, make) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(make, plugin);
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
      expect(sinkEvent(record.events)).toMatchObject({
        type: 'block',
        findings: [{ ruleId: 'sqli.sink', source: via, key: 'name' }],
      });
    },
  );

  it.each(['query', 'body'] as const)('serves benign input in the %s', async (via) => {
    for (const name of ['ann', 'DROP TABLE users; -- or 1=1']) {
      const res = await ask(app, name, via);
      expect(res.status).toBe(200);
    }
    expect(await (await ask(app, 'ann', via)).json()).toEqual([{ name: 'ann' }]);
    expect(sinkEvent(record.events)).toBeUndefined();
  });

  it('answers a scanner probe at the request layer', async () => {
    const res = await fetch(`${app.url}/.env`);
    expect(res.status).toBe(403);
    expect(record.events[0]?.findings[0]?.ruleId).toMatch(/^probe\./);
  });

  it('leaves a sync handler that answers later alone', async () => {
    expect(await (await fetch(`${app.url}/later`)).json()).toEqual({ later: true });
  });

  it('keeps serving after a block', async () => {
    await ask(app, ATTACK, 'query');
    expect((await ask(app, 'bob', 'query')).status).toBe(200);
    expect(record.errors).toEqual([]);
    expect(app.logged).toEqual([]);
  });
});
