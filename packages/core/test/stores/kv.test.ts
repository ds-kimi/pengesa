import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type KvNamespaceLike, KvStore } from '../../src/index.ts';
import { storeContract, T0, W } from './contract.ts';

// A real KV namespace, the one workerd serves to a Worker, through Miniflare.

let mf: Miniflare;
let kv: KvNamespaceLike;

beforeAll(async () => {
  mf = new Miniflare({
    workers: [
      {
        config: {
          name: 'kv-host',
          compatibilityDate: '2026-12-01',
          env: { RATE: { type: 'kv' } },
          manifest: {
            mainModule: 'w.mjs',
            modules: {
              'w.mjs': { type: 'esm', contents: 'export default { fetch: () => new Response() };' },
            },
          },
        },
      },
    ],
  });
  kv = (await mf.getKVNamespace('RATE')) as unknown as KvNamespaceLike;
}, 60_000);

afterAll(() => mf.dispose());

describe('KvStore', () => {
  storeContract(() => new KvStore(kv, { prefix: `t${Math.random()}:` }));

  it('stores counts as JSON with an expiry KV accepts', async () => {
    const puts: unknown[] = [];
    const spy: KvNamespaceLike = {
      get: (key) => kv.get(key),
      put: (key, value, options) => {
        puts.push(options);
        return kv.put(key, value, options);
      },
      delete: (key) => kv.delete(key),
    };
    await new KvStore(spy).hit('short', 1_000, T0);
    await new KvStore(spy).hit('long', 10 * W, T0);
    expect(puts).toEqual([{ expirationTtl: 60 }, { expirationTtl: 1200 }]);
    expect(JSON.parse((await kv.get('pengesa:rl:long')) ?? '')).toEqual({
      windowStart: T0,
      current: 1,
      previous: 0,
    });
  });
});
