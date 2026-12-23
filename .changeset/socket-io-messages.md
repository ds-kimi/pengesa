---
"pengesa": patch
---

Security: the values of a Socket.IO event were not compared with the queries, commands, paths and hosts of its handler, since `42["event",{...}]` is not JSON. They now are, over WebSocket and long polling, and so is the JSON inside SignalR, STOMP and other packets. A WebSocket message that `ws` keeps until it is done with the one before is no longer compared with the values of that other message.
