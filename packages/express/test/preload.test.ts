import { install } from '@pengesa/node';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { type Running, recorder, startApp, versions } from './support/app.ts';

// The file `init` writes calls `install()`, and the guide mounts the adapter
// as well. The adapter then has the request rules, and only it.

const first = recorder();
install({ mode: 'monitor' }, { log: false, sinks: first.sinks, onError: first.onError });
const middleware = pengesa({ mode: 'monitor' }, { log: false, blockResponse: () => undefined });

let app: Running;
beforeAll(async () => {
  app = await startApp(Object.values(versions)[0] as never, middleware);
});
afterAll(() => app.close());

it('runs the request rules of the adapter after a preload without any', async () => {
  await fetch(`${app.url}/.env`);
  const ids = first.events.flatMap((event) => event.findings.map(({ ruleId }) => ruleId));
  expect(ids).toContain('probe.dotenv');
});

it('says which option of the second call is not used', () => {
  expect(first.errors.map(String).join()).toContain('blockResponse of the second one is not used');
});
