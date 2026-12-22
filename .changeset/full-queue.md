---
"pengesa": patch
---

Event sinks that send in the background: while the queue was full, every dropped event wrote an error of its own, so an attack during an outage of the endpoint filled the log. The first drop is now reported at once, then their number at most every 10 seconds and when the queue is empty again.
