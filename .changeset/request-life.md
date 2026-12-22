---
"pengesa": patch
---

Security, on Node servers:

- A WebSocket handshake, and any other `upgrade` or `connect` request, went past `deny.ips`, `restrict`, rate limits and the rules of the request layer. They now apply, and a refusal is answered on the socket.
- `count: 'failures'` limits did not count failed logins over HTTP/2.
- `guardJob()` started from a WebSocket message, a raw HTTP/2 stream or another job did not check the values of that one.
- A `request` detector set to block only reported when the client added a body the handler does not read. It now refuses when the handler begins to answer.
- A client could switch a detector off for everybody by making it throw twenty times. One that worked before now stays on; one that never worked is tried again once a minute.

Fixed as well: a `blockResponse` with a status or a header that cannot be sent, or an `onError` that throws, could end the process while a request was refused; `res.setHeaders()` after a refusal threw; an HTTP/2 handler threw after a detector refused its request; processes that share a status file could break it and stop writing it. A second `install()` that asks for another configuration than the first is now reported, since the first one stays.
