---
'pengesa': patch
---

Settings that protect nothing are now said, at start-up and in `pengesa doctor`: a rule id that no rule has (with the one that was meant), a detector named in `rules` and never passed, an `allow` entry that matches every request, an unknown install option, a rule set to `'block'` whose hook is off. `pengesa/fetch` and `withPengesa` print these too.

An adapter mounted after the `pengesa.mjs` that `init` writes now adds its request rules. Before, the first installation had none and the second was ignored in silence, so probes such as `/.env` were not reported.

`doctor` also says when no request rule runs, when the detectors of the project were not passed, and when nothing loads the entry file. `replay` says how many requests it could not judge for want of the call the app makes. `init` no longer calls a file it did not write "monitor".
