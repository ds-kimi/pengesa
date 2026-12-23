---
"pengesa": patch
---

`guard()` tells `onError` when it is given an object that only looks like `pg` or `mysql2`, such as a `mariadb` pool or PGlite: its `query()` is checked, and its other methods and connections are not. It said nothing before.
