# Fetch API servers

`pengesa/fetch` is for any server that hands you a `Request` and takes a
`Response`: SvelteKit, React Router, Nuxt (h3), Astro, Cloudflare Workers,
Bun, Deno. It is Edge-safe.

```ts fragment
import { pengesa } from 'pengesa/fetch';

const guard = pengesa({ mode: 'monitor' }); // once, at start-up

// per request:
const blocked = await guard.check(request, clientAddress);
if (blocked) return blocked;
```

- `check(request, address)` returns the 403 to send, or nothing.
- `inspect(request, address)` returns the full decision.
- `fetch(request)` returns a `fetch` that refuses a non-public host named
  by a value of that request. Use it where a request value can steer an
  outbound call. Call `check` first, or make the call before your code reads
  the body: a body that was already read cannot be checked, and that is
  reported to `onError`.

Pass the client address from your platform. Without it, rate limits count
nothing.

## Recipes

Each one is built and attacked by `packages/fetch/test/e2e/recipes.e2e.ts`.

| Framework | Where the guard goes | Recipe |
|---|---|---|
| SvelteKit | `handle` in `src/hooks.server.ts` | [`examples/sveltekit`](../../examples/sveltekit/README.md) |
| React Router | root `middleware`, plus a splat route | [`examples/react-router`](../../examples/react-router/README.md) |
| Nuxt | a Nitro server middleware | [`examples/nuxt`](../../examples/nuxt/README.md) |
| Astro | `onRequest`, with on-demand rendering | [`examples/astro`](../../examples/astro/README.md) |

React Router runs root middleware only when some route matches, so add a
splat route or a scanner's probes go unseen. Astro pages that are
prerendered never reach middleware at request time. In Nuxt, and in any app on
h3 1, call `readRawBody` before `toWebRequest`, as the recipe does: h3 hands a
body out once, and a route that calls `readBody()` after the guard would wait
for ever.

## The sink layer on Node

This entry is the request layer. When the app runs on Node (SvelteKit's
`adapter-node`, a Nuxt Node server), add the sink layer by loading pengesa
before the server starts:

```sh
npx pengesa init                       # writes pengesa.mjs
node --import ./pengesa.mjs build      # your start command, with --import
```
