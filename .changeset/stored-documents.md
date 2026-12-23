---
"pengesa": patch
---

MongoDB: `insertMany`, and the documents of a `bulkWrite`, were refused when the client sent a field such as `$ne` to be stored. As for `insertOne`, only filters and updates are now checked.
