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

// Monitor mode, the default: everything runs and is reported.

const record = recorder();
const middleware = pengesa({}, { log: false, sinks: record.sinks, onError: record.onError });

describe.each(Object.entries(versions))('%s on Node, monitor mode', (_name, Hono) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(Hono, middleware);
  });
  afterAll(() => app.close());

  it('lets the injection run and reports it', async () => {
    record.events.length = 0;
    const res = await ask(app, ATTACK, 'query');
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveLength(2);
    expect(sinkEvent(record.events)).toMatchObject({ type: 'flag' });
  });
});
