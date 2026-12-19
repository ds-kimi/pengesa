import { Redis as IoRedis } from 'ioredis';
import { createClient } from 'redis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEngine, RedisStore } from '../../src/index.ts';
import { storeContract, T0, W } from './contract.ts';
import { FakeRedis } from './support/fake-redis.ts';
import { serveResp } from './support/resp-server.ts';

// Real ioredis and node-redis clients against a stand-in server that speaks
// the Redis protocol, so both client shapes are exercised end to end.

const redis = new FakeRedis();
let server: Awaited<ReturnType<typeof serveResp>>;
let io: IoRedis;
let node: ReturnType<typeof createClient>;
const clock = (now: number) => {
  redis.now = () => now;
};

beforeAll(async () => {
  server = await serveResp(redis);
  io = new IoRedis(server.url, { lazyConnect: true, maxRetriesPerRequest: 0 });
  await io.connect();
  node = createClient({ url: server.url });
  await node.connect();
});

afterAll(async () => {
  io.disconnect();
  await node.destroy();
  await server.close();
});

describe('RedisStore with ioredis', () => {
  storeContract(() => new RedisStore(io, { prefix: 'io:' }), clock);
});

describe('RedisStore with node-redis', () => {
  storeContract(() => new RedisStore(node, { prefix: 'node:' }), clock);
});

describe('RedisStore on the server side', () => {
  it('keeps one hash per key, expiring two windows after it opened', async () => {
    clock(T0);
    await new RedisStore(io).hit('k', W, T0);
    expect(redis.exec(['PTTL', 'pengesa:rl:k'])).toBe(2 * W);
    expect([...(redis.data.get('pengesa:rl:k')?.fields.keys() ?? [])]).toEqual([String(T0)]);
  });

  it('drops the field no window reads any more when a new one opens', async () => {
    const store = new RedisStore(node, { prefix: 'gc:' });
    for (const step of [0, 1, 2]) {
      clock(T0 + step * W);
      await store.hit('k', W, T0 + step * W);
    }
    expect([...(redis.data.get('gc:k')?.fields.keys() ?? [])]).toEqual([
      String(T0 + W),
      String(T0 + 2 * W),
    ]);
  });

  it('loses no hit when many arrive at once', async () => {
    clock(T0);
    const store = new RedisStore(io, { prefix: 'burst:' });
    await Promise.all(Array.from({ length: 50 }, () => store.hit('k', W, T0)));
    expect((await store.peek('k', W, T0)).current).toBe(50);
  });

  it('limits requests through the engine, shared by two instances', async () => {
    const config = { mode: 'block' as const, rateLimits: [{ id: 'api', limit: 2, window: W }] };
    const now = () => T0 + 5;
    clock(T0);
    const a = createEngine(config, { store: new RedisStore(io, { prefix: 'e:' }), sinks: [], now });
    const b = createEngine(config, {
      store: new RedisStore(node, { prefix: 'e:' }),
      sinks: [],
      now,
    });
    const request = { method: 'GET', url: '/api', platformIp: '203.0.113.5' };
    const actions = [];
    for (const engine of [a, b, a]) actions.push((await engine.inspect(request)).action);
    expect(actions).toEqual(['allow', 'allow', 'block']);
  });

  it('fails open when Redis fails', async () => {
    const broken = {
      hincrby: () => Promise.reject(new Error('connection lost')),
      hget: () => Promise.reject(new Error('connection lost')),
      hdel: () => Promise.resolve(0),
      pexpire: () => Promise.resolve(0),
      del: () => Promise.resolve(0),
    };
    const errors: unknown[] = [];
    const engine = createEngine(
      { mode: 'block', rateLimits: [{ id: 'api', limit: 1, window: W }] },
      { store: new RedisStore(broken), sinks: [], onError: (e) => void errors.push(e) },
    );
    const decision = await engine.inspect({ method: 'GET', url: '/', platformIp: '203.0.113.5' });
    expect(decision).toMatchObject({ action: 'allow', error: 'connection lost' });
    expect(errors).toHaveLength(1);
  });
});
