# Express and NestJS

Express 4 and 5, on Node.

```sh
npm install pengesa
```

## In the app

```js
import express from 'express';
import { pengesa, pengesaErrors } from 'pengesa/express';

const app = express();
app.use(pengesa({ mode: 'monitor' })); // first
app.use(express.json());
// ... your routes ...
app.use(pengesaErrors()); // last
```

`pengesa(config, options)` installs the hooks when it is called, so call
it before the first query. It puts the request layer in front of the HTTP
server and hooks the sinks; the middleware itself mostly passes requests
on. In CommonJS, call it above the `require()` of the rest of the app: a file that did
`const { readFile } = require('fs')` before keeps the function that nothing checks, and
the start-up line names it. In ES modules every `import` runs first, so
`const run = promisify(execFile)` at the top of any file keeps such a function too, and
nothing says so: write it inside a function, or use the [preload file](#or-with-a-preload-file).
`pengesaErrors()` is an error middleware: a block at a sink has
already written the 403, and without it Express's final handler can cut
that answer short.

On Express 4, an `async` handler that rejects is not passed to error
middleware. The block still happens and the 403 is written, but the
rejection is unhandled unless the route calls `next(error)`. Express 5
does this for you.

## Or with a preload file

```sh
npx pengesa init
```

On an Express app `init` writes `pengesa.mjs`, to load before the app:

```sh
node --import ./pengesa.mjs server.js
```

It prints the new `start` script when yours is a plain `node` call. A
preload installs before any of your imports, so even a driver imported at
the top of the entry file is hooked. Keep `pengesaErrors()`.

`install` from `pengesa/node`, which that file calls, runs the sink layer and no
request rule: a scanner that asks for `/.env` is not reported, and `doctor` says
so. With `app.use(pengesa())` in the app as well, the adapter adds its request
rules to that installation. To have both from one file, let it call the adapter:

```js
// pengesa.mjs
import { pengesa } from 'pengesa/express';

pengesa({ mode: 'monitor' });
```

If both a preload and `pengesa(config)` run, the first installation wins: the
second config is not read, and what it asked for otherwise is named once on
stderr. Put the config in the preload file.

## Databases

Drivers are hooked when pengesa installs before they are loaded. If you
bundle the server, or a hook shows as `installed, not yet seen` in
`npx pengesa doctor`, wrap the client:

```js
import { guard } from 'pengesa/express';
const pool = guard(new Pool());
```

With Prisma, always write it: no driver is hooked under the engine of versions 5
and 6. It checks the raw queries, `$queryRaw` and the like, on Prisma 5, 6 and 7, and
the filters of model calls for [an object where a text was expected](../rules/nosqli.sink.md).

```js
const prisma = guard(new PrismaClient());
```

## NestJS

Nest on Express uses this adapter, with two differences: call `pengesa()`
before `NestFactory.create`, and hand blocks to `pengesaErrors()` from a
global exception filter, because Nest catches handler errors before
Express sees them. [`examples/nest`](../../examples/nest/README.md) has both
files.

Nest on Fastify: see [Fastify](fastify.md#nestjs).
