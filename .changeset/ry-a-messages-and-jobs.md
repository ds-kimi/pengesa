---
"pengesa": patch
---

Security: two requests that were not compared in full, without a word about it, now are compared, or reported as `input.untracked`:

- A WebSocket message with more than 1,000 values, or a body or message that starts with 1,000 empty packets or lines. What came after them was not looked for in queries, commands, paths and hosts.
- A `guardJob()` started from a request whose body is longer than `body.maxBytes`, is in an encoding that cannot be read, or that marked more texts with `untrusted()` than are kept.
