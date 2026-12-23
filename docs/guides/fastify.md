# Fastify

Fastify 4 and 5, on Node.

```js
import Fastify from 'fastify';
import { pengesa } from 'pengesa/fastify';

const app = Fastify();
await app.register(pengesa({ mode: 'monitor' })); // before your routes
```

`pengesa(config, options)` installs the hooks when it is called and
returns a plugin. The plugin applies to the whole app, as
`fastify-plugin` would make it, without depending on it.

What the plugin adds:

- It keeps the request context through body parsing. Fastify reads the
  body in stream callbacks that run outside the request's async context,
  so without the plugin a POST handler would reach the database with no
  request attached.
- It wraps each route added after it, so a block that already answered
  403 ends quietly instead of being logged as an error.

Register it before your routes. Routes added earlier still block, but
Fastify logs the block at error level.

A function of Node that a file keeps at its top before that, such as
`promisify(execFile)`, is not checked: [Express](express.md#in-the-app) says when.

`npx pengesa init` on a Fastify app writes `pengesa.mjs` for
`node --import ./pengesa.mjs server.js`. Register the plugin as well, for
the context through body parsing. The file runs no request rule; to have them, let
it call the adapter, as for [Express](express.md#or-with-a-preload-file), from
`pengesa/fastify`.

Bundled or not-yet-seen drivers: wrap the client with `guard()` from
`pengesa/fastify`, as described for [Express](express.md#databases).

## NestJS

On `@nestjs/platform-fastify`, call `pengesa()` before `NestFactory.create`,
then `await app.register(plugin)`. Nest catches handler errors before Fastify
sees them, so without a global filter a block still answers 403, but Nest
logs it as an unhandled error:

```ts fragment
@Catch()
export class PengesaFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse();
    if (isBlockedError(error) && reply.raw.writableEnded) return;
    super.catch(error, host);
  }
}
```

`isBlockedError` comes from `pengesa/fastify`, `BaseExceptionFilter` from
`@nestjs/core`. Mount it with
`app.useGlobalFilters(new PengesaFilter(app.get(HttpAdapterHost).httpAdapter))`.
