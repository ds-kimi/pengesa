---
"pengesa": patch
---

Security: an application that installs `mongodb` next to Mongoose often has two versions of the driver, and only its own was hooked: queries of Mongoose models were not checked. Every copy of `mongodb`, `mysql2` and `better-sqlite3` is now hooked, as those of `pg` were. Also checked now: values filled in by a `queryFormat` of `mysql` and `mysql2`, `bulk.raw()` of MongoDB, `createTagStore()` of `node:sqlite`, and what runs in the callback of `changeUser` or `ping`.

`findOne` and `countDocuments` of MongoDB are reported once in monitor mode, not twice.
