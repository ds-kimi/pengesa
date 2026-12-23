---
"pengesa": patch
---

`guardJob`:

- A job that is a `function*` or an `async function*` was not checked: its code runs after the call has returned. It is now, to its last part.
- The function it returns has as many parameters as the handler. Bull reads that to know whether a processor calls `done`, and BullMQ whether it takes the signal of a cancelled job, so a wrapped one got neither.
