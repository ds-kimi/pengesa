---
'pengesa': minor
---

Attack waves: 15 distinct probe paths from one address within 60 seconds add one `wave.scan` finding (new preview rule) summarising the paths and probe rules, so a sink can send one message per scan. Opt-in `waves: { block: '10m' }` with `rules: { 'wave.scan': 'block' }` refuses that address for the duration, in this instance only.
