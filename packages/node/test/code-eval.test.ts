import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hookReport } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';

let app: TestApp;
const EVAL = 'eval';
const global = globalThis as unknown as Record<string, (code: string) => unknown>;
const indirect = global[EVAL];

beforeAll(async () => {
  app = await startApp(
    { mode: 'block', rules: { 'code.sink': 'block' } },
    {
      '/eval': (req, res) => {
        res.end(String(global[EVAL]?.(`"${param(req.url, 'v')}"`)));
      },
    },
    { hooks: { eval: true } },
  );
});
afterAll(async () => {
  await app.server.close();
});

describe('eval, when opted in', () => {
  it('is replaced', () => {
    expect(global[EVAL]).not.toBe(indirect);
    expect(hookReport().hooks.some((hook) => hook.name === 'eval')).toBe(true);
  });

  it('blocks a value that leaves its string and runs one that does not', async () => {
    const bad = await app.get(`/eval?v=${encodeURIComponent('" + (this.pwned = 1) + "')}`);
    expect(bad.status).toBe(403);
    expect((globalThis as { pwned?: number }).pwned).toBeUndefined();
    const good = await app.get(`/eval?v=${encodeURIComponent('hello there')}`);
    expect(await good.text()).toBe('hello there');
  });
});
