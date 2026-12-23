---
"pengesa": patch
---

Security:

- `safeFetch` of `pengesa/hono` on Edge checked nothing after Hono's `bodyLimit` when the client sent its body in chunks: the middleware puts another `Request` in the context, and the guard was looked up by the first one.
- `guardAction` where the HTTP server cannot be hooked: a client could name a server action as a value under `toJSON`, and the values next to it were not looked for in queries and commands.

Fixed as well:

- `guardRoute` with a schema refused a GET with `Content-Type: application/json` and no body, which many API clients send. The schema now reads its query.
- `withPengesa` on a Node server says once, to `onError`, which of its settings are not in use because `register()` was given others.
- `blockResponse` in `pengesa/fetch`, `pengesa/hono` and `withPengesa` can choose `cache-control` and `content-type` among its headers, as on Node.
