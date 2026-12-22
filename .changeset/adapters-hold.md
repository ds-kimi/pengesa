---
"pengesa": patch
---

Security:

- Next.js: `restrict` and rate limits by path did not apply to `/_next/data/<build>/admin.json`, which gives the content of `/admin` to anybody who asks for it. They now do.
- `guardAction` where the HTTP server cannot be hooked: a `BigInt` or an object that holds itself among the arguments switched off the checks of the whole call, and values in a `Map`, a `Set`, binary data or a nested form were not looked for.
- `withPengesa`, `pengesa/fetch` and `pengesa/hono`: a client that broke off its own body was not inspected at all. A failing `clientIp` had the same effect in `withPengesa`.
- `guardRoute`: with `Content-Type: Application/JSON`, in capitals, the schema read the query and not the body.
- Express and Koa without the HTTP hook, with the middleware mounted under a path: `restrict` and the other settings by path saw the path without its prefix.
- Fastify 4: `GET http://host?/admin` was not seen as `/admin`.

Fixed as well, in the Next.js guards: a rate-limit store that is down made every guarded call fail, and now the call runs uncounted; a sign-in that ends in `redirect()` counted as a failure; a broken JSON or form body was a crash of the route, and is now a 400.
