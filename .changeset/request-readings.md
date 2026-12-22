---
"pengesa": patch
---

Security: a request is now read the way more parsers read it. A value got past every sink check when it was sent after `#` to Fastify, in a multipart part with its own charset or a misleading head, in one whose value starts with the boundary, as a JSON cookie (`j:[...]`), as a name in brackets (`sort[...]`), in a GraphQL document sent on its own, in XML text cut by a comment, or as the last of thousands of fields. `docs/bypass-log.md` lists every case.
