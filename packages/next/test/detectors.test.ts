import { defineDetector, type SecurityEvent } from '@pengesa/core';
import { expect, it } from 'vitest';
import { withPengesa } from '../src/edge.ts';
import { guardAction, guardRoute, isBlockedError, register } from '../src/index.ts';

// The application's own detectors, through the guards on a server whose
// HTTP dispatch is not hooked, and through the proxy on Edge.

const events: SecurityEvent[] = [];
const sinks = [{ name: 'test', write: (event: SecurityEvent) => void events.push(event) }];
const detectors = [
  defineDetector({
    id: 'app.price',
    on: 'request',
    why: 'the price comes from the client',
    check: ({ request }) =>
      JSON.stringify(request.body ?? null).includes('"price"')
        ? { reason: 'a price was sent' }
        : undefined,
  }),
];
const config = { mode: 'block', rules: { 'app.price': 'block' } } as const;
register(config, { log: false, sinks, detectors, hooks: { dispatch: false } });

const post = (body: unknown) =>
  new Request('https://app.test/api/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'app.test' },
    body: JSON.stringify(body),
  });

it('run in guardRoute', async () => {
  let ran = 0;
  const route = guardRoute(async () => Response.json({ ran: ++ran }));
  expect(((await route(post({ price: 1 }), {})) as Response).status).toBe(403);
  expect(ran).toBe(0);
  expect(((await route(post({ item: 1 }), {})) as Response).status).toBe(200);
});

it('run in guardAction, on its arguments', async () => {
  const action = guardAction(async (input: unknown) => input);
  const refused = await action({ price: 1 }).catch((error: unknown) => error);
  expect(isBlockedError(refused)).toBe(true);
  expect(await action({ item: 1 })).toEqual({ item: 1 });
});

it('run in withPengesa on Edge', async () => {
  const proxy = withPengesa(() => 'next', config, { sinks, detectors });
  expect(((await proxy(post({ price: 1 }))) as Response).status).toBe(403);
  expect(await proxy(post({ item: 1 }))).toBe('next');
  expect(events.every((event) => event.findings[0]?.ruleId === 'app.price')).toBe(true);
});
