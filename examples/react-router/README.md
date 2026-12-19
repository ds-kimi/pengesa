# React Router with pengesa

React Router (framework mode) speaks the Fetch API, so it uses the generic
entry, `pengesa/fetch`. Two files matter:

- `app/root.tsx` puts the guard in the root route's `middleware`, which
  runs before every loader and action, for document and data requests.
- `app/routes.ts` has a splat route (`*`). Middleware runs only when a
  route matches; without the splat route a request for `/.env` would get
  React Router's own 404 and never reach the guard.

The guard itself lives in `app/pengesa.server.ts`, so it never ends up in
the browser bundle. The middleware has no client address to give it, so
rate limits count nothing unless your server passes one.

## Run it

```sh
pnpm install && pnpm build      # at the root of the repository
cd examples/react-router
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
