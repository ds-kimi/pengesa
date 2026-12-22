---
"pengesa": patch
---

`pengesa forge check` only runs the files it has read: an import with a space at its end, or of a folder next to a file of the same name, made Node open another one. A detector that `pengesa/detectors/index.ts` imports and does not list is shown as not in use, where it was called proved. `Array.fromAsync`, `Object.getPrototypeOf` and the like are refused in a detector, and a `/*` in a `#!` line no longer hides the code below it, here and in `forge map`.
