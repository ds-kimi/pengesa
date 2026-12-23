---
"pengesa": patch
---

Fixed in `pengesa ai`:

- An email address with `--`, `-1` or `.1` right after it, as in `ann@example.com-- `, was sent as it is. It is now masked like the others.
- A secret in JSON that an error or a header repeats, and the end of a password with an `@` in it, were sent.
- `triage` and `suggest` read an answer that holds other brackets around its JSON: prose, a quoted payload, or the thoughts some local models print.
- A provider that cannot be reached is named, with its address and the cause, and no longer only `fetch failed`.

`pengesa dashboard --ingest` now answers a body that is too large with 413; it cut the connection before.
