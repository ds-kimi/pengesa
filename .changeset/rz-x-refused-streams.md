---
"pengesa": patch
---

The body of a refused HTTP/2 upload is read and thrown away. Node kept it, and past 10 MB refused every new request on the same connection, which behind a proxy are those of other clients.
