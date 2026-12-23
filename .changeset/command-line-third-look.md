---
"pengesa": patch
---

Fixed in the command line:

- `init` on Next.js 16 with a `middleware.ts`: the lines to add exported `proxy`, which Next does not run from that file, so the request layer stayed off. They now export `middleware`. On Next.js 15, a `proxy.ts` no longer keeps `middleware.ts` from being written.
- `replay` counted a request as allowed when its body was given as an object and not as text; it now says what to correct. It also reads files with a byte order mark and `exports.config` of a CommonJS file, refuses a config that is no object where it silently took the defaults, names the reason of the layer that decided, and uses the rules of Next.js only in an app that declares it.
- `dashboard`: an event that arrived while the page was updating, or while it was disconnected, was not shown until the next one.
- `report`: a control character between a backslash and a bar let a value out of its table cell.
- `doctor`, `routes` and `replay` with an empty `PENGESA_STATUS_FILE` looked at the folder of the app instead of the default file.
