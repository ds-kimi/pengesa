import { Hono } from 'hono';
import { afterAll, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { recorder, startApp } from './support/app.ts';

// The guide gives this setting for a sign-in. Node sees the status of an
// answer, so the app must start with it, and the limit must hold.

const { sinks } = recorder();
const rateLimits = [
  { id: 'login', path: '/login', limit: 2, window: '1m', count: 'failures' as const },
];
const middleware = pengesa({ mode: 'block', rateLimits }, { sinks, log: false });
const app = await startApp(Hono, middleware, (hono) => {
  hono.post('/login', async (c) => c.text('', (await c.req.text()) === 'right' ? 200 : 401));
});
afterAll(() => app.close());

it('counts the failed answers of a Hono app on Node', async () => {
  const login = async (body: string) =>
    (await fetch(`${app.url}/login`, { method: 'POST', body })).status;
  const answers: number[] = [];
  for (const body of ['right', 'wrong', 'right', 'wrong', 'right']) answers.push(await login(body));
  expect(answers).toEqual([200, 401, 200, 401, 429]);
});

it('still refuses the setting where no answer is seen', () => {
  const hooks = { dispatch: false };
  expect(() => pengesa({ rateLimits }, { sinks, log: false, hooks })).toThrow(/failures/);
});
