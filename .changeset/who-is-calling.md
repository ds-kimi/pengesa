---
"pengesa": patch
---

Security, on Node servers:

- `count: 'failures'`: an HTTP/2 client that lets no byte of a body through was never counted, and could try passwords without end. The failure now counts when the status is sent.
- WebSocket: the tenant and the user named at the handshake did not hold for the messages, so `tenant.sink`, `deny.users` and `ownedBy` had nobody to check. They now hold, also when named by the handler of an earlier message. On a socket that serves several tenants, call `setTenant` in each message.
- `setTenant` and `setUser` did nothing, without a word, with an id that is not a text or a number, such as an `ObjectId`. This is now reported once to `onError`, and a `bigint` is accepted.

Fixed as well: a client that left while a slow rate-limit store was asked left a handler that never heard `close`; a second `install()` with other detectors than the first is now reported.
