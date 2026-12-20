---
'pengesa': patch
---

HTTP/2 servers that answer with the `stream` event (raw h2 servers, gRPC) get a request context: the values of the pseudo-headers and of the stream body are checked at every sink, the stream's listeners run in that context, and a request blocked at dispatch is answered `:status 403`. A compatibility server (`http2.createServer(handler)`) still counts, captures and judges each request once.
