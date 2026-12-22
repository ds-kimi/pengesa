---
"pengesa": patch
---

Security, `ssrf.sink` and `path.sink`: a client that sent its body late got past the check when the body named an address or a file the application had already used in the same request. Also checked now: names resolved with `new dns.Resolver()`, redirects followed by undici's `redirect` interceptor, `Function(['a', 'b'], body)` (as lodash templates call it), the constructors of async and generator functions, and `new vm.Script(buffer)`.

`path.sink` now also reports a request that opens a file of secrets by its plain name (`/file?name=.env`, `.npmrc`, `id_rsa`, `.git/config`, `.aws/credentials`). `.env.example` and its kind are left alone.
