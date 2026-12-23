---
"pengesa": patch
---

Security: `untrusted()` marked nothing in the rows of the `mysql` driver or in a whole result of `@libsql/client`, and said nothing. Both are now read, and `onError` is told once when a value, such as an entity of an ORM, had nothing to mark.
