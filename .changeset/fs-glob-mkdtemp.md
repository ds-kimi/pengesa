---
'pengesa': patch
---

The `fs` hook also checks `glob`, `globSync` and `fs.promises.glob` (each pattern and the `cwd` option), `mkdtemp` (the prefix) and `readlink`. `fs.promises.glob` throws a blocked call at once, since it returns an iterator rather than a promise.
