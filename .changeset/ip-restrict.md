---
'pengesa': minor
---

New `restrict` option: `[{ path: '/admin/**', ips: ['10.0.0.0/8'] }]` refuses a matching path to every address outside its list, under the new stable rule `ip.restrict`. pengesa warns at startup and in `doctor` when `trustProxy` is off.
