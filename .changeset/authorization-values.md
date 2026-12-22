---
"pengesa": patch
---

Security: what a client writes in `Authorization` is checked where the application uses it: an API key after `Bearer`, the user and password of `Basic`, the `kid` and the claims of a JWT, a parameter of `Digest`. An injection sent there reached queries, commands and files in block mode without a word. Events mask the value, and the request rules still do not read the header.
