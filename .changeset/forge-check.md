---
"pengesa": minor
---

`pengesa forge check` proves the detectors in `pengesa/detectors/` against their own cases, written with the new `defineCases`: every attack caught, every normal use let through, and at least one attack that neither the built-in rules in block mode nor another detector refuses. The cases are played twice, by two clients, so that a check that counts outside `memory` or knows the test is not proved. Exit code 1 when one in use is not proved, also one made inside the index. `pengesa forge map --lock` records the ways into the app in `pengesa/map.lock.json`, and `forge check --changed` fails while a new or changed one has neither a detector nor a recorded reason for needing none.
