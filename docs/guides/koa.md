# Koa

Koa 2 and 3, on Node.

```sh
npm install pengesa
```

## In the app

```js
import Koa from 'koa';
import { pengesa } from 'pengesa/koa';

const app = new Koa();
app.use(pengesa({ mode: 'monitor' })); // first
// ... body parser, router, your middleware ...
```

`pengesa(config, options)` installs the hooks when it is called, so call it
before the first query. It puts the request layer in front of the HTTP
server and hooks the sinks. The middleware does one more thing: a block at
a sink throws inside your handler after the 403 is written, and the
middleware catches it, so Koa neither logs it as a crash nor writes a 500
over the answer. Any other error goes on to Koa unchanged. Mount it first
so it wraps everything below it.

A function of Node that a file keeps at its top before that, such as
`promisify(execFile)`, is not checked: [Express](express.md#in-the-app) says when.

With `hooks: { dispatch: false }`, or a server that is not Node's, the
middleware runs the request layer itself.

## Or with a preload file

```sh
npx pengesa init
```

On a Koa app `init` writes `pengesa.mjs`, to load before the app:

```sh
node --import ./pengesa.mjs app.js
```

Keep `app.use(pengesa())` as well: it is what settles sink blocks. If both
a preload and `pengesa(config)` run, the first installation wins and the
second config is not read.

The file `init` writes runs no request rule. To have them, let it call the adapter,
as for [Express](express.md#or-with-a-preload-file), from `pengesa/koa`.

## Databases

Drivers are hooked when pengesa installs before they are loaded. If you
bundle the server, or a hook shows as `installed, not yet seen` in
`npx pengesa doctor`, wrap the client:

```js
import { guard } from 'pengesa/koa';
const pool = guard(new Pool());
```

[`examples/koa`](../../examples/koa/README.md) is a runnable app.
