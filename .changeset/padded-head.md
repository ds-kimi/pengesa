---
"pengesa": patch
---

Security: a value behind 1,000 other fields of the query, or 1,000 other cookies, is looked for like any other. It got past every sink check, block mode included, and only `input.untracked` reported it. The limit of 1,000 values stays for a body: `docs/limits.md` says what that leaves open.
