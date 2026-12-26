---
"pengesa": patch
---

The Nuxt recipe reads the body with `readRawBody` before it hands the request to the guard. Without that line, a route that calls `readBody()` never answered: h3 hands a body out once. If you copied the recipe, add the line. `withPengesa` and `pengesa/fetch` no longer read the body when pengesa is switched off.
