import { Miniflare } from 'miniflare';
import { describe, expect, it } from 'vitest';
import { bundle } from './edge/bundle.ts';
import { EXPECTED, run } from './edge/scenarios.ts';

// The Edge entry: request layer, rate limit and `safeFetch`, with no Node
// API. In-process on Node first, then inside workerd through Miniflare.

describe('pengesa/hono on the Edge entry', () => {
  it('runs on Node with the Edge entry', async () => {
    expect(await run()).toEqual(EXPECTED);
  });

  it('runs inside workerd', async () => {
    const code = await bundle('export default { fetch: async () => Response.json(await run()) };');
    const mf = new Miniflare({
      workers: [
        {
          config: {
            name: 'pengesa-hono',
            compatibilityDate: '2026-12-01',
            manifest: {
              mainModule: 'worker.mjs',
              modules: { 'worker.mjs': { type: 'esm', contents: code } },
            },
          },
        },
      ],
    });
    try {
      const response = await mf.dispatchFetch('http://localhost/');
      expect(await response.json()).toEqual(EXPECTED);
    } finally {
      await mf.dispose();
    }
  }, 60_000);
});
