---
"pengesa": patch
---

Security, for paths and commands that hold a request value:

- `path.sink` missed a climb in a path built with `new URL(value, base)` when the value ended in `#` or `?x`, held a tab, or began with `file:` and no slash (`file:../key`); behind a name with backslashes (`x\x\x/../../key`) outside Windows; written as `x/../../..`; and sent with encoded slashes under a route that takes the rest of the address.
- `shell.sink` missed a value written right after a substitution and a `#` (`v-$(date)#${value}`).
- With `trustProxy` set to a number and a proxy that connects over a Unix socket, the client address was read one entry too far left in `X-Forwarded-For`, which is an entry the client writes. Rate limits, `restrict` and address lists went by it.

Fixed as well: a name in another script on `outbound.allow` (`bücher.example`) never matched, since the connection goes to its `xn--` form.
