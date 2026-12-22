---
"pengesa": minor
---

Detectors: checks you write for your own application, run next to the built-in rules. `defineDetector` declares one on the request or on a dangerous call (`request`, `sql`, `mongo`, `shell`, `file`, `outbound`), and the new `detectors` option of `install`, every adapter, `pengesa/fetch` and `withPengesa` takes the list. A detector reports until `rules: { 'app.your-id': 'block' }` turns it on, lets the call through when it fails, and is switched off after 20 failures in a row; `pengesa doctor` says so. Rule ids starting with `app.` are now kept for them.
