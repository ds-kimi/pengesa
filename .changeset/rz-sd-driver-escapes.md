---
"pengesa": patch
---

`sqli.sink` knows how MySQL drivers write line breaks and other control characters. A quote followed by a line break, escaped correctly, was blocked in MySQL; and a payload with a line break in it, escaped that way for SQLite or under `NO_BACKSLASH_ESCAPES`, was missed.
