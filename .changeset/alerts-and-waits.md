---
'pengesa': patch
---

Security: a client can no longer stop an alert by naming the host of the webhook, or the file of the events, in the request that causes it. `outbound.allow` no longer refuses the event sinks either.

A rate-limit store that accepts a call and never answers holds a request for 2.5 seconds at most, and so does an event sink; both are reported to `onError`. Long rate-limit keys and probe paths are kept as their start and a hash. `stdoutSink()` escapes control characters that JSON leaves as they are.

New warnings at startup: a path pattern written like a route (`/users/:id`), an unknown key in a rate limit or in `body`, and `trustProxy: true` next to a list of addresses. A pattern may be written percent-encoded.
