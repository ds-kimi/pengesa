---
'pengesa': patch
---

`otlpSink({ url: undefined })`, from a variable that is not set, throws the `PENGESA_CONFIG` error it promises, and no `TypeError`.
