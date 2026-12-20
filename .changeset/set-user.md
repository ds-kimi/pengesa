---
'pengesa': minor
---

`setUser({ id })` names the user of the request (Node, from `pengesa/node` and every adapter): events carry `user.id`, `deny.users` refuses listed users under the new stable rule `user.deny`, and `rateLimits[].key` can be `'user'` or a function of the request. Guard `auth` callbacks may return the user to name it.
