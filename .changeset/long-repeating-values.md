---
"pengesa": patch
---

Security: long values that repeat themselves (`1||1||1||...`) held the server for seconds to minutes when one of them was written into a query, in monitor mode too. The search for request values in a call now takes a time that follows the length of the request.

A value written bare into a query is found even when a long text before it holds tens of thousands of copies of it.
