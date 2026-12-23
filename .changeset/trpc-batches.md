---
"pengesa": minor
---

What is set on one tRPC procedure holds when a client joins its calls. `/api/trpc/user.me,auth.login?batch=1` walked around a `restrict` entry, a rate limit or a detector on `/api/trpc/auth.login`; with `batch` in the query, each name is now read as a path of its own. tRPC 10 and 11 were tried, on their Node, Express and Fetch adapters.

- **Rate limits with a `path` count each call of a batch**, since tRPC runs each. If you have a limit on `/api/trpc/**`, a page that makes ten calls at once now counts ten: check that the limit is high enough. A limit without a `path` still counts requests.
- An `allow` entry opens a batch only when it matches every call.
- A store of your own gets a fourth argument in `hit`, `times`. One that ignores it counts a batch as one, and `onError` is told once.
- `/api/trpc/x/auth.login`, which runs `auth.login` on the Express adapter of tRPC 11, is held by `restrict`, limits and detectors on `/api/trpc/auth.login` too.
- Other addresses are read as before, with a comma or not.

<!-- Nothing to tell: rate-limits and lists in docs/features.json already name the calls of a tRPC batch -->
