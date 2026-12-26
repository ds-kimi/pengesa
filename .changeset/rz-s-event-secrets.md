---
'pengesa': patch
---

Events no longer hold a password in the name of a field (JSON sent as a form), a session id in a path (`;jsessionid=`), the login of an address (`http://user:password@host`), a field called `pwd` or `credentials`, or what a client sent under a secret name to `neverFromClient` or `trap`. Masking a long path takes linear time.
