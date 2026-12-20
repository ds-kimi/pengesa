---
'pengesa': patch
---

Every copy of `pg` on disk is hooked (the one the app resolves, copies nested in another package's `node_modules`, and pnpm's store), and calls are counted per copy. When a copy has seen no call, the hook report and `doctor` say so, e.g. `pg: active (3 calls seen; 2 copies on disk, 1 seen)`; an app with one copy reports as before.
