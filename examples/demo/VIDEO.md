# Launch video: shot list

Two minutes, screen recording of a terminal and a browser side by side.
Every command is real and runs on the demo in this folder; nothing is
staged. Record at 1920x1080, terminal font at 20 pt or more.

| # | Time | Screen | What happens | Voice-over |
|---|---|---|---|---|
| 1 | 0:00-0:10 | Browser on `localhost:3000` | The demo shop, search for "lamp" | "A small Next.js shop. It has the bugs real apps have." |
| 2 | 0:10-0:30 | Terminal, shop running with `PENGESA_MODE=off` | `node attack.mjs`-style requests one by one: `curl` the search with the `UNION` payload, the password hash scrolls by; the preview route returns the internal token | "SQL injection, command injection, SSRF. All of them work." |
| 3 | 0:30-0:45 | Terminal | `npm install pengesa`, `npx pengesa init`: it writes `instrumentation.ts` in monitor mode | "One package, no account. One command." |
| 4 | 0:45-1:05 | Terminal split: shop log above, attacks below | Same attacks again in monitor mode. Each one still works, and a JSON event appears in the log naming the rule, the parameter and the value | "Monitor mode first: nothing is blocked, everything is reported." |
| 5 | 1:05-1:20 | Browser on `npx pengesa dashboard` | The events from shot 4 on the local dashboard; open one, show the copied allow snippet | "Your events stay on your machine. See what would have been blocked." |
| 6 | 1:20-1:35 | Editor on `lib/pengesa-config.ts` | Switch to block mode, the reviewed rules on by name. Restart | "When the reports look right, switch to block." |
| 7 | 1:35-1:50 | Terminal | Same attacks: 403 each time; the internal stand-in shows no request reached it; the password list hits the rate limit before the right password | "The query never runs. The command never starts. The request never leaves." |
| 8 | 1:50-2:00 | Terminal | `pnpm demo` table, all three columns, then the normal traffic row: all ok, 0 events | "Normal traffic goes through. Apache-2.0, on npm as pengesa." |

## Notes for the recording

- Shots 1 to 3 run on a copy of the shop with `instrumentation.ts`
  removed, so `npx pengesa init` in shot 3 has something to write. From
  shot 4 on, use the demo's own `instrumentation.ts`: it also writes events
  to `.pengesa/`, where the dashboard reads them.
- Shots 2, 4 and 7 use the same `curl` lines, typed once and recalled with
  the arrow key, so viewers see the input does not change, only the mode.
- Start each run with a fresh shop (`npm start` again): the database lives
  in memory, and the rate limit counts per process.
- Never show a real key, address or account. All secrets in the demo are
  fake and say so.
- End card: the table from `pnpm demo`, the repository address, the line
  "Detects attacks in your app and stops them at the dangerous call."
