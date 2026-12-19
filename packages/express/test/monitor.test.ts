import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

// Monitor mode, the default: an attack is reported and nothing is stopped.

const record = recorder();
const middleware = pengesa({}, { log: false, sinks: record.sinks, onError: record.onError });

describe.each(Object.entries(versions))('%s, monitor mode', (_name, make) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(make, middleware);
  });
  afterAll(() => app.close());

  it.each(['query', 'body'] as const)(
    'reports an injection in the %s and lets it run',
    async (via) => {
      record.events.length = 0;
      const res = await ask(app, ATTACK, via);
      expect(res.status).toBe(200);
      expect(await res.json()).toHaveLength(2);
      expect(sinkEvent(record.events)).toMatchObject({
        type: 'flag',
        mode: 'monitor',
        findings: [{ ruleId: 'sqli.sink', source: via }],
      });
    },
  );

  it('reports nothing for benign input', async () => {
    record.events.length = 0;
    expect((await ask(app, '50% off', 'body')).status).toBe(200);
    expect(sinkEvent(record.events)).toBeUndefined();
  });
});
