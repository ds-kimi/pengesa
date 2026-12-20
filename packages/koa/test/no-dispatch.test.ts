import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { ATTACK, ask, type Running, recorder, startApp, versions } from './support/app.ts';

// With dispatch left alone the middleware does the work: request layer,
// context for the sinks, and the 403.

const record = recorder();
const middleware = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block', 'probe.dotenv': 'block' } },
  { log: false, sinks: record.sinks, onError: record.onError, hooks: { dispatch: false } },
);

describe.each(Object.entries(versions))('%s, dispatch not hooked', (_name, make) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(make, middleware);
  });
  afterAll(() => app.close());

  it.each(['query', 'body'] as const)('blocks an injection in the %s', async (via) => {
    app.ran.length = 0;
    expect((await ask(app, ATTACK, via)).status).toBe(403);
    expect(app.ran).toEqual([]);
    expect(app.crashes).toEqual([]);
  });

  it('serves benign input', async () => {
    expect(await (await ask(app, 'ann', 'body')).json()).toEqual([{ name: 'ann' }]);
  });

  it('runs the request layer itself', async () => {
    expect((await fetch(`${app.url}/.env`)).status).toBe(403);
    expect(app.crashes).toEqual([]);
  });
});
