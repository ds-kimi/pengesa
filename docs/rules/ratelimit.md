# `ratelimit`: more requests than you allow

One client went over a limit that you set in `rateLimits`, or in the `rateLimit` of a guard.
With `mode: 'block'` it gets a 429 answer that says when to come back.

With this limit:

```js config
rateLimits: [{ id: 'login', path: '/api/login', methods: ['POST'], limit: 5, window: '1m' }],
```

Reported, at the sixth request:

```text reported ratelimit
POST /api/login ×6
client: 203.0.113.7
```

Not reported:

```text allowed ratelimit
POST /api/login ×5
client: 203.0.113.7
```

## Attack or false alarm

- **One address, many accounts, on a sign-in route**: somebody tries passwords.
- **Every client under one address**: a mistake in the settings. Behind a proxy, all requests
  seem to come from it until you set
  [`trustProxy`](../guides/configuration.md#the-client-address).
- **An office or a school**: many people behind one address. Count by user, or raise the
  limit.
- **Your own script or your uptime check**: a false alarm.

## What to do now

1. Look at the address in the event. If it is the one of your proxy, set `trustProxy`.
2. On a sign-in route, count failures and not visits, so that people who know their password
   are never refused.
3. If your app runs in several copies, each one counts for itself. Give them a
   [shared store](../guides/rate-limit-stores.md).

## Change what the rule does

This rule is stable: with `mode: 'block'` it refuses. To refuse while everything else only
reports, and to count failures only:

```js config
rateLimits: [{ id: 'login', path: '/api/login', limit: 5, window: '15m', count: 'failures' }],
rules: { ratelimit: 'block' },
```

Back to reporting, or without a limit for one address:

```js config
rateLimits: [{ id: 'api', path: '/api/**', limit: 100, window: '1m' }],
rules: { ratelimit: 'monitor' },
allow: [{ ip: '198.51.100.20', rules: ['ratelimit'] }],
```

## What it misses

- An attack from many addresses, each under the limit.
- A flood of traffic. The limit runs inside the app that it protects: stop floods in front
  of it.
- On Edge, a client whose address is not known is not counted.

The details are in [limits](../limits.md#rate-limits-and-path-patterns).
