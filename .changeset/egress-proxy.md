---
"pengesa": patch
---

An application that calls out through a forward proxy at a private address no longer has the public hosts its clients name refused as internal ones, with undici, with proxy agents, and on sockets kept open.

Security: a redirect answered through such a proxy, to an internal host that the application dials without it (`NO_PROXY`), is now followed for `node:http` too.
