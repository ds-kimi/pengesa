# SvelteKit with pengesa

SvelteKit speaks the Fetch API, so it uses the generic entry,
`pengesa/fetch`. The file that matters is `src/hooks.server.ts`: the guard
is built once, and `handle` answers with its 403 or passes the request on.

```ts
export const handle: Handle = async ({ event, resolve }) =>
  (await guard.check(event.request, event.getClientAddress())) ?? resolve(event);
```

This is the request layer: probes, protocol abuse, rate limits, deny
lists, and flags for injection shapes. With `adapter-node`, the sink layer
can be added by loading pengesa before the server starts
(`node --import ./pengesa.mjs build`, the file `npx pengesa init` writes).

## Run it

```sh
pnpm install && pnpm build      # at the root of the repository
cd examples/sveltekit
npm install
npm run build
PENGESA_EXAMPLE_MODE=block npm start
```

```sh
curl -i localhost:3000/       # 200
curl -i localhost:3000/.env   # 403
```

`packages/fetch/test/e2e/recipes.e2e.ts` runs the same steps against the
packed package.
