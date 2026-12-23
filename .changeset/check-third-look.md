---
"pengesa": patch
---

`pengesa forge check` refuses a detector that takes from `pengesa` something that sends events, such as `webhookSink`: it called the network and was proved. A detector that `index.ts` takes by name from another file, or from outside the folder, is no longer passed over in silence. When a check fails on recorded traffic, the result and the report say so. `pengesa skills` writes nothing when `AGENTS.md` or `CLAUDE.md` changed while its question was open; it used to undo that change.
