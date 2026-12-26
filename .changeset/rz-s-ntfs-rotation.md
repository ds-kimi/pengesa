---
"pengesa": patch
---

`pengesa dashboard` on Windows no longer loses events when the file sink starts a new file: NTFS numbers files past what a JavaScript number holds, and the new file was taken for the old one.
