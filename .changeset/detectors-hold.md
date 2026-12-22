---
"pengesa": patch
---

Security, detectors of the application:

- On Node 22 and 24, a body that names a charset and holds a list thousands of levels deep made every detector that reads `request.body` fail, `neverFromClient` included, and the request passed.
- `sequence` with `count: 'same'` took `SÁVE10`, or `SAVE10` with an invisible character in it, for another code than `SAVE10`. MySQL finds the same row with each of them.

Fixed as well:

- `memory.hit` and `memory.seen` with one key and two windows used one count for both.
- A client that had started a long count could lose its share of 5,000 for good to short ones that were over.
- `onlyFiles` refused every file of a folder written with `//` or `/./`.
