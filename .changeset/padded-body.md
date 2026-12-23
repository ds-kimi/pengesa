---
"pengesa": minor
---

Thousands of values in a body no longer hide the one that comes after them. pengesa keeps 1,000 values of a body, and a list of 1,000 numbers in front of a payload was enough to get it past every sink, with only `input.untracked` to say so. A request with more values, or more forms of them, than are kept is now read again and compared in full with the query, command, path, connection or compiled code.

- Nothing to configure, and nothing changes for other requests.
- The work is bounded: 50 ms for one request in all, 4 ms for each call after the first. Parsing the body is one step that is not cut, so a hostile one can cost more. `input.untracked` now reports only what is past `body.maxBytes`, cannot be read, or did not fit in that time, so large imports are mostly no longer reported.
- The checks that go by the names of fields (`nosqli.sink` on MongoDB and Prisma filters) still have the 1,000 values only, and say so with `input.untracked`.

<!-- Nothing to tell: docs/features.json already names large bodies, this only says what the work can cost -->
