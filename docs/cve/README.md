# Known vulnerabilities

The vulnerabilities of Next.js and React that pengesa has a rule for. Each page says which
versions are open, which one has the fix, what to do if you cannot update today, and what
pengesa sees of it.

**The update is the fix.** A rule buys time, for the attacks whose shape is known.

| Vulnerability | What happens | First fixed releases |
|---|---|---|
| [CVE-2026-29057](cve-2026-29057.md) | Next.js: a second request hidden in a first, through a rewrite to another server | `next` 15.5.13, 16.1.7 |
| [CVE-2025-55182](cve-2025-55182.md) | React and Next.js: anybody runs code on the server (React2Shell) | `next` 15.0.5, 15.1.9, 15.2.6, 15.3.6, 15.4.8, 15.5.7, 16.0.7 |
| [CVE-2025-29927](cve-2025-29927.md) | Next.js: the middleware is skipped, and the sign-in check in it | `next` 12.3.5, 13.5.9, 14.2.25, 15.2.3 |

This list is short on purpose: a vulnerability gets a rule only when its attack looks like
nothing that normal traffic sends. It is not a list of everything wrong with an old version.
For that, run `npm audit`, and install the newest release of your line.

`npx pengesa doctor` compares your installed version with the same list.
