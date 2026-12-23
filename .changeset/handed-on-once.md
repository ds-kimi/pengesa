---
"pengesa": patch
---

A request that the application hands to another server with `emit('request', req, res)`, or after `checkContinue`, was looked at a second time and counted twice against rate limits. It is now looked at once.
