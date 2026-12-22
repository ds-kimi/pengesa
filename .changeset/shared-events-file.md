---
'pengesa': patch
---

`fileSink`: the workers of a cluster write to one events file, and lost events when several of them rotated it at the same moment. One rotates now, and the others go on writing.
