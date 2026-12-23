---
"pengesa": patch
---

Security: `sequence` with `count: 'same'` took a code written in the digits of another script (`SAVE1٠`), with marks of another script or with letters such as `ø` for another code, while MySQL finds the same row. They now count as one.
