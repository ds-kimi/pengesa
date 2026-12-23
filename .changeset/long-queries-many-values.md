---
"pengesa": patch
---

Checking a long query against a request with many values takes a fraction of the time: an `INSERT` of 1,000 rows built from a JSON body, some 60 to 90 ms before, takes about 4. Thousands of values that repeat one character (`-----1`, `------2`, ...) held the server for seconds.

The first query, command or file of a request with a large body of prose is checked sooner as well.
