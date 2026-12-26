# Nuxt with pengesa

Nuxt's server (Nitro, on h3) can hand out a Fetch `Request`, so it uses the
generic entry, `pengesa/fetch`. The file that matters is
`server/middleware/pengesa.ts`. Nitro runs server middleware first on every
request, pages and API routes alike; returning the guard's 403 ends the
request there.

```ts
const WITH_BODY = ['PATCH', 'POST', 'PUT', 'DELETE'];

export default defineEventHandler(async (event) => {
  if (WITH_BODY.includes(event.method)) await readRawBody(event, false);
  const blocked = await guard.check(toWebRequest(event), getRequestIP(event));
  if (blocked) return blocked;
});
```

`readRawBody` comes first because h3 hands the body out once. It keeps what
it read, for the guard and for `readBody()` in your routes; without that line
a route that reads its body never answers. The whole body is then in memory,
as with `readBody()`: limit its size in the proxy in front.

`getRequestIP(event)` without `xForwardedFor` is the socket's address,
which a client cannot forge. Behind a proxy, set `trustProxy` in the
config and pass `{ socketIp: getRequestIP(event) }` instead, so pengesa
reads `X-Forwarded-For` only from the proxies you trust.

## Run it

```sh
pnpm install && pnpm build      # at the root of the repository
cd examples/nuxt
npm install
npm run build
PENGESA_EXAMPLE_MODE=block npm start
```

```sh
curl -i localhost:3000/       # 200
curl -i localhost:3000/.env   # 403
curl -i localhost:3000/api/echo -H 'content-type: application/json' -d '{"a":1}'   # {"a":1}
```

`packages/fetch/test/e2e/recipes.e2e.ts` runs the same steps against the
packed package.
