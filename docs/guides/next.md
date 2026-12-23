# Next.js

Next.js 15 and 16, App Router, on Node and on Edge.

```sh
npm install pengesa
npx pengesa init
```

## On a Node server (`next start`, standalone, Docker)

`init` writes `instrumentation.ts` (in `src/` if your app lives there):

```ts
import { register as pengesa } from 'pengesa/next';

export function register() {
  pengesa({ mode: 'monitor' });
}
```

That is the whole install. `register()` runs once when the server starts.
It puts the request layer in front of Next's HTTP server and hooks the
sinks: database drivers, `child_process`, `fs`, outbound connections. The
config and the options are described in [configuration](configuration.md).

`register()` reads the installed `next` version and leaves out the rules
for vulnerabilities that version has fixed.

### Paths with a language

With `i18n` in `next.config`, Next serves `/admin` at `/en/admin` as well, also
for the default language. pengesa does not read that setting: give `restrict`
and rate limits by path both `/admin` and `/*/admin`.

### Bundled database drivers

Next bundles server code. A driver that ends up inside the bundle is not
the one pengesa hooked, and `doctor` will show it as `installed, not yet
seen`. Two fixes:

```ts
// next.config.ts: keep the driver out of the bundle
export default { serverExternalPackages: ['mysql2'] };
```

```ts
// or wrap the client where you create it
import { guard } from 'pengesa/next';
import { Pool } from 'pg';

export const db = guard(new Pool());
```

`guard()` works whatever the bundler did, for `pg`, `postgres`, `mysql2`,
`better-sqlite3`, `node:sqlite` and `mongodb`. It returns the same object,
so types do not change.

### Prisma

Give the client to `guard()` where you make it:

```ts
import { guard } from 'pengesa/next';
import { PrismaClient } from '@prisma/client';

export const prisma = guard(new PrismaClient());
```

This checks what you send with `$queryRaw`, `$queryRawUnsafe`, `$executeRaw`
and `$executeRawUnsafe`, on Prisma 5, 6 and 7, with or without a driver
adapter. Transactions and clients made with `$extends` are covered too. A
second `new PrismaClient()` needs its own `guard()`.

It also reads the filters of every call on a model. A sign-in that passes
`password` from the body to `findFirst` lets in whoever sends
`{ "not": "" }` or `{}` as the password. That is reported as
[`nosqli.sink`](../rules/nosqli.sink.md).

## Server actions and route handlers

`guardAction` and `guardRoute` add checks that only your code can define:

```ts
'use server';
import { guardAction } from 'pengesa/next';
import { z } from 'zod';

export const rename = guardAction(
  z.object({ name: z.string().max(100) }),
  async ({ name }) => { /* ... */ },
  { rateLimit: { limit: 10, window: '1m' }, auth: async () => isSignedIn() },
);
```

```ts
// app/api/search/route.ts
import { guardRoute } from 'pengesa/next';
import { z } from 'zod';

export const POST = guardRoute(
  async (request, context, input) => Response.json(await search(input.q)),
  { schema: z.object({ q: z.string() }), rateLimit: { limit: 30, window: '1m' } },
);
```

In order: origin check (an unsafe request from another site is refused
under `csrf.origin`; add hosts with `allowedOrigins`), rate limit, `auth`,
then the schema. Any [Standard Schema](https://standardschema.dev) works:
zod, valibot, arktype.

The schema of `guardRoute` reads a JSON or form body, or the query when there is
no body or the `content-type` is neither. Use `input`, the third argument: a body your
handler reads itself under another type was not validated.

A refused action throws an error with a `code`: `PENGESA_BLOCKED`,
`PENGESA_INVALID_INPUT` (with `issues`) or `PENGESA_UNAUTHORIZED`. Pass
`onRefused` to return a value instead, which suits `useActionState`. A
refused route answers 403, 400 with the issues, or 401.

When `auth` returns the user (any object with an `id`) instead of `true`,
the guard calls `setUser` with it on Node: events carry the id and
`deny.users` refuses that user. On Edge the id is not used.

The origin and the rate limit follow the mode: in monitor mode a
cross-site call is reported and runs. The schema and `auth` are your
rules and always apply.

## On Vercel or another function host

Where the platform runs your server code without Next's own HTTP server,
pengesa cannot see the request at dispatch. `init` notices `vercel.json`,
`.vercel/`, a `wrangler` config or `open-next.config.ts`, or you pass
`--edge`, and also writes `proxy.ts` (Next 16) or `middleware.ts`
(Next 15):

```ts
import { withPengesa } from 'pengesa/next';

export const proxy = withPengesa(undefined, { mode: 'monitor' });
export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
```

That runs the request layer, on the paths of `matcher` and no other: a path left out of
it has no request layer on such a host, and nothing reports it. For the sink layer, wrap route handlers in
`guardRoute` and actions in `guardAction`: they start the request context
the sinks read, so a block at a sink is a 403 instead of a 500. A route
that is not wrapped is not seen, and `doctor` counts its sink calls as
calls without a context.

This path is built and tested with dispatch switched off; it has **not
been run on Vercel**, since no deployment was made. See
[limits](../limits.md#nextjs-adapter).

Your own proxy logic goes in the first argument:

```ts fragment
export const proxy = withPengesa((request) => {
  if (!request.cookies.has('session')) return NextResponse.redirect(new URL('/login', request.url));
}, config);
```

On a plain Node server with Next 16, the request layer has already run when
`proxy.ts` is called, with the config of `register()`. A setting that only
`withPengesa` was given is not used there, and that is reported once to
`onError`: keep one config in a file and give it to both.

## On the Edge runtime

The Edge build of `pengesa/next` imports no Node code. It has `register`,
`withPengesa`, `guardAction`, `guardRoute`, `guard`, `guardJob`, `guardTool` and `untrusted`, not
`setUser`, `setTenant`, `withoutTenant` or `hookReport`: import those only in
code that runs on Node. Only the request layer runs there: there is no database driver or
shell to hook. The client address is unknown unless you pass `clientIp`
in the options, and without it rate limits count nothing. The installed
Next version cannot be read either; pass it as `versions` so the CVE rules
match.

## Next 15 on a Node server

Next 15 runs `middleware.ts` in its Edge sandbox even on a Node server, so
a request would be inspected twice and flags reported twice. `init` writes
a middleware only for Edge and function hosts; on a plain Node server you
do not need one. Next 16's `proxy.ts` runs in the server process and does
not have this problem.

## Example

[`examples/demo`](../../examples/demo/README.md) is a small vulnerable shop
with pengesa installed. `pnpm demo` attacks it with pengesa off, in
monitor mode and in block mode.
