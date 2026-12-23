---
"pengesa": patch
---

Security: values that reach a query, a command or a file without the decoding pengesa expected are now found.

- Koa's `ctx.cookies.get()` gives a cookie as it was sent, so `%41` next to the payload hid it. The same for `req.url`, a parameter cut out by hand, and a form or JSON body stored whole.
- `JSON.stringify(req.body)` written into a query or a command: a `"`, a backslash or a line break next to the payload hid it.
- One label of the host, as in `req.subdomains` or `host.split('.')[0]`, and the names of cookies and headers.
- A route parameter that is a part of a segment, as in `/:id.json` or `/:from-:to`.
- Hono: a payload next to a broken escape (`%ff`) in a path or a query, and `c.req.path`.
