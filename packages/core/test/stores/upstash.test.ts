import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEngine, UpstashStore } from '../../src/index.ts';
import { storeContract, T0, W } from './contract.ts';
import { FakeRedis } from './support/fake-redis.ts';
import { serveUpstash } from './support/upstash-server.ts';

const TOKEN = 'test-token';
const redis = new FakeRedis();
let server: Awaited<ReturnType<typeof serveUpstash>>;
const clock = (now: number) => {
  redis.now = () => now;
};

beforeAll(async () => {
  server = await serveUpstash(redis, TOKEN);
});

afterAll(() => server.close());

describe('UpstashStore', () => {
  storeContract(() => new UpstashStore({ url: `${server.url}/`, token: TOKEN }), clock);

  it('sends one request per hit', async () => {
    clock(T0);
    const store = new UpstashStore({ url: server.url, token: TOKEN, prefix: 'one:' });
    const before = server.requests;
    await store.hit('k', W, T0);
    expect(server.requests - before).toBe(1);
    expect(redis.exec(['PTTL', 'one:k'])).toBe(2 * W);
  });

  it('fails open on a refused token, and says why', async () => {
    const errors: unknown[] = [];
    const engine = createEngine(
      { mode: 'block', rateLimits: [{ id: 'api', limit: 1, window: W }] },
      {
        store: new UpstashStore({ url: server.url, token: 'wrong' }),
        sinks: [],
        onError: (e) => void errors.push(e),
      },
    );
    const decision = await engine.inspect({ method: 'GET', url: '/', platformIp: '203.0.113.5' });
    expect(decision).toMatchObject({ action: 'allow', error: 'Upstash answered 401' });
    expect(errors[0]).toMatchObject({ code: 'PENGESA_STORE' });
  });
});
