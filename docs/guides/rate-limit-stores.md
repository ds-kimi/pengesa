# Rate-limit stores

Rate limits count per client address over a sliding window (estimated from
the current and the previous fixed window), under the stable rule
`ratelimit` ([configuration](configuration.md)). Where the counters live is
the `store` option.

```ts fragment
rateLimits: [{ id: 'login', path: '/api/login', methods: ['POST'], limit: 5, window: '1m' }],
```

## Memory (default)

Counters in the process. Right for one server. With several instances, or
serverless functions that come and go, each one counts on its own, so a
client gets `limit` times the number of instances. `npx pengesa doctor`
warns when rate limits run on a memory store.

## Redis

```ts
import Redis from 'ioredis';
import { install } from 'pengesa/node'; // or any adapter
import { RedisStore } from 'pengesa/stores';

const store = new RedisStore(new Redis(process.env.REDIS_URL, {
  maxRetriesPerRequest: 1,
  commandTimeout: 200,
}));

install(config, { store });
```

Takes a connected ioredis or node-redis client; it stays yours to close.
`HINCRBY` is atomic, so concurrent instances never lose a hit. Set a
command timeout on the client: one that queues commands while it
reconnects (ioredis does by default) makes requests wait for it.

## Upstash

```ts
import { UpstashStore } from 'pengesa/stores';

const store = new UpstashStore({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});
```

REST, so it works on Edge and in functions. One HTTP request per counted
hit.

## Cloudflare Workers KV

```ts
import { KvStore } from 'pengesa/stores';

const store = new KvStore(env.RATE_LIMITS);
```

Best effort. KV has no atomic increment and takes up to a minute to
propagate a write, so concurrent hits can be lost and a client can go
over the limit. Use it to slow down a password list, not to enforce a
quota.

## When the store fails

The request is allowed and the error reported. A rate limiter that took
the site down with its database would be worse than none.

## Your own

A store implements `RateLimitStore` from `pengesa/stores`:

```ts fragment
interface RateLimitStore {
  hit(key: string, windowMs: number, now: number, times?: number): WindowCounts | Promise<WindowCounts>;
  peek(key: string, windowMs: number, now: number): WindowCounts | Promise<WindowCounts>;
  reset(key: string): void | Promise<void>;
  close(): void | Promise<void>;
}
// WindowCounts: { current, previous, windowStart }: hits in the current
// fixed window, in the one before it, and when the current one started.
```

`times` is how many hits to add, one when it is left out. It is more than one for a
tRPC [batch](configuration.md#path-patterns), which is several tries in one request: a
store that ignores it counts the batch as one, and `onError` is told once.

See `packages/core/src/stores` for the three above.
