# NestJS with pengesa

NestJS runs on Express here, so it uses `pengesa/express`. Two things
differ from a plain Express app:

1. **Install before `NestFactory.create`.** `pengesa()` installs the hooks
   when it is called; calling it first means they are in place before the
   first query. Then mount the returned middleware with `app.use`.
2. **A global exception filter instead of `pengesaErrors()` as middleware.**
   Nest catches a handler's errors itself, so Express's error middleware
   never sees them. `PengesaFilter` passes the block to `pengesaErrors()`
   and every other error to Nest. Without it the request is still blocked
   with a 403, but Nest logs the block as an unhandled error.

The files that matter are `src/main.ts` and `src/pengesa.filter.ts`.
`src/users.controller.ts` builds a query by string concatenation on purpose,
to have something to block.

On `@nestjs/platform-fastify`, register the plugin from `pengesa/fastify`
instead: `await app.register(pengesa())`. Nest's exception layer sits in
front of Fastify's there too, so keep a filter like this one, written
against `reply.raw`: the [Fastify guide](../../docs/guides/fastify.md#nestjs) has it.

## Run it

```sh
pnpm install && pnpm build      # at the root of the repository
cd examples/nest
npm install
npm run build
PENGESA_EXAMPLE_MODE=block npm start
```

```sh
curl "localhost:3000/users?name=ann"              # [{"name":"ann"}]
curl "localhost:3000/users?name=x'%20OR%20'1'='1" # 403, the query did not run
```

`packages/express/test/e2e/nest.e2e.ts` runs the same steps against the
packed package.
