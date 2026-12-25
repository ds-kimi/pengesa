---
"pengesa": minor
---

`forge map` learns the names of your own access checks. List them in `pengesa/forge.json`, `{ "checks": ["demand", "access.check"] }`: the ways in that go through one leave the list to look at first, the map says how many go through each, and `forge check --changed` fails when a route loses one.
