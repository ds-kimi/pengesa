---
'pengesa': patch
---

`guardJob()` gives every run a context of its own. A job started while a request is still being answered also checks that request's values, but no longer runs in the request's context: it reports as `JOB` with its own name, the request's allow list does not apply to it, and its marks are not added to the request's. A timer or queue loop started from a request no longer inherits that request for the life of the process. Without `install()`, `guardJob()` and `untrusted()` write one line to stderr, once per process, saying that nothing is checked.
