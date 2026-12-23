# Hono

One import, two builds: `pengesa/hono` picks the right one from the
runtime.

```ts
import { Hono } from 'hono';
import { pengesa, pengesaErrors, safeFetch } from 'pengesa/hono';

const app = new Hono();
app.use(pengesa({ mode: 'monitor' })); // first
app.onError(pengesaErrors());
```

Hono catches a handler's error before any middleware sees it, so
`pengesaErrors()` goes to `app.onError`. Pass your own handler to it for
every other error.

## On Node (`@hono/node-server`)

The Node build installs the hooks: the request layer at dispatch and the
sink layer, as with Express. The middleware passes requests on.

A function of Node that a file keeps at its top before that, such as
`promisify(execFile)`, is not checked: [Express](express.md#in-the-app) says when.

## On Cloudflare Workers, Bun and Deno

The Edge build runs the request layer only. There is no database driver
or shell to hook. Bun and Deno take this build on purpose: neither runs a
Hono app through a Node `http.Server`, so Node hooks would be reported as
installed and never fire.

For outbound calls a request value can steer, use `safeFetch(c)`:

```ts fragment
app.get('/preview', async (c) => {
  const res = await safeFetch(c)(c.req.query('url')!);
  return c.text(await res.text());
});
```

It refuses a host that a value of this request named and that is not
public. It judges the host by its text: there is no DNS lookup on these
runtimes, so a public name that resolves to a private address passes.
Plain `fetch` calls are not checked. On Node, `safeFetch` is plain `fetch`,
since the connect-level check already covers every call.

## The client address

- Workers: `cf-connecting-ip`, which Cloudflare overwrites.
- Node, Bun, Deno: the socket address, with `trustProxy` applied.
- Anywhere else, or behind another proxy: pass `clientIp: (c) => ...`.

On Deno the kill switch needs `--allow-env=PENGESA_MODE`; without it the
variable is not read.

Tested on Node 22 to 26, workerd through Miniflare, Bun 1.5 and Deno 2.9
in process. Vercel Edge, Netlify and Fastly are not verified.
