---
'pengesa': patch
---

`path.sink` finds a climb that `path.join` or `path.resolve` applied when the application adds up to two names of its own after the request value (`path.join(themes, theme, '.env')` with `theme=../..`, `path.join(uploads, folder, 'upload-1.mjs')` with `folder=../../vendor`). A value made only of `..` segments is reported when it climbs at least twice into a path that holds no `..`.
