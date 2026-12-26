---
"pengesa": patch
---

A refused outbound call no longer takes others along. Through an agent of `node:http` with `maxSockets`, the calls of other clients that waited for its connection were refused as well.
