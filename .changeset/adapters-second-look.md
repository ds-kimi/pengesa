---
"pengesa": patch
---

`guard.fetch` of `pengesa/fetch` and `safeFetch` of `pengesa/hono` on Edge let a call to a private host through when the request had a `Host` header that is no host name, or when the call was given a `Request` of another class. Both are now checked, and a body that your code read before pengesa could is reported to `onError`. `guardRoute` and `guardAction` no longer refuse a request of your own site when the proxy in front writes the default port in `x-forwarded-host`.
