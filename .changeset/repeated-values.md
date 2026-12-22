---
"pengesa": patch
---

Security: a request with two long values that repeat the same few characters, one half as long as the other, could hold the server for seconds when the longer one reached a query, a shell command or compiled code: 3 seconds for a body of 150 kB. The time now follows the length of the values, and as many places are looked at as before. Version 0.4.0 is not affected.

Faster: a request that makes many queries, or sends many plain values, costs less than with 0.4.0.
