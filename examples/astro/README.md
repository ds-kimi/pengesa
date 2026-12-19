# Astro with pengesa

Astro middleware gets a Fetch `Request`, so it uses the generic entry,
`pengesa/fetch`. The file that matters is `src/middleware.ts`:

```ts
export const onRequest = defineMiddleware(
  async (context, next) => (await guard.check(context.request, context.clientAddress)) ?? next(),
);
```

Middleware runs at request time only for pages rendered on demand, which
is why `astro.config.mjs` sets `output: 'server'`. A prerendered page is a
file the server hands out without running any of your code.

## Run it

```sh
pnpm install && pnpm build      # at the root of the repository
cd examples/astro
npm install
npm run build
PENGESA_EXAMPLE_MODE=block npm start
```

```sh
curl -i localhost:4321/       # 200
curl -i localhost:4321/.env   # 403
```

`packages/fetch/test/e2e/recipes.e2e.ts` runs the same steps against the
packed package.
