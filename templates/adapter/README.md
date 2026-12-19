# A new adapter

An adapter maps a framework's request to what pengesa reads and applies
the decision. This template is for a framework that hands middleware a
Web `Request` and expects a `Response`, the most common shape today. It
builds on `@pengesa/fetch`, which already reads the request and writes
the 403.

1. **Copy this folder** to `packages/<framework>/` and replace `example`
   with the framework's name in `package.json` and the code.
2. **Match the framework's middleware signature** in `src/index.ts`. Keep
   the order: request layer first, then the app.
3. **Allow the imports** in `tests/boundaries.test.ts`: an adapter may
   import `core`, `fetch`, `rules`, and `node` if it runs on Node. Nothing
   imports `ai` or `cli`.
4. **Publish it as a subpath** of the one package:
   - `packages/pengesa/src/<framework>.ts`: `export * from '@pengesa/<framework>';`
   - an entry in `packages/pengesa/tsdown.config.ts`;
   - an `exports` entry in `packages/pengesa/package.json`, with the
     `edge-light` and `workerd` conditions if it runs there, and the
     framework as an optional peer dependency.
5. **Test it against the real framework**, as a dev dependency, with an
   attack that is blocked, a normal request that passes, and monitor mode
   that only reports. `test/index.test.ts` shows the three.
6. **Write the guide** in `docs/guides/<framework>.md`, add a row to the
   support table in the README, and the limits you found to
   `docs/limits.md`.

## On Node

If the framework runs on Node's HTTP server, call `install()` from
`@pengesa/node` in the adapter, as `packages/express` does: dispatch then
runs the request layer and starts the context the sinks read, and the
middleware only passes requests on. Two things to check for each
framework:

- **Does the body parser keep the async context?** Fastify's does not, and
  needs a hook that puts it back (`packages/fastify/src/hooks.ts`). Test a
  POST that reaches a database.
- **Who sees a thrown block first?** A block at a sink throws an error
  with `code: 'PENGESA_BLOCKED'` after the 403 is written. The framework
  must not turn it into a 500 or log it as a crash: Express needs an
  error middleware, Hono an `onError`, Nest a filter.

The [Hono adapter](../../packages/hono) has both builds behind one import
and is the fullest example.
