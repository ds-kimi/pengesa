---
'pengesa': patch
---

WebSocket messages are checked. After a WebSocket handshake, each message the client sends is read from the socket, and the listeners that handle it run in a context holding the handshake's values and that message, so a query, command, file or outbound call built from a message field is checked like one built from a request body. Messages compressed with `permessage-deflate` are not inflated and are reported under `input.untracked`. Listeners of a socket upgraded to another protocol, or of a `connect` tunnel, now run in the handshake's context.
