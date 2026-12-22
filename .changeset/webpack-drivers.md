---
"pengesa": patch
---

Security: in a server bundled with webpack, pengesa included, no database driver was hooked, those kept out of the bundle and `node:sqlite` included: webpack replaces the call that finds them with `undefined`. The startup line said `not on disk`, and queries were not checked. Next.js was not concerned. Drivers are hooked there now, as with other bundlers.
