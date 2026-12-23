---
"pengesa": minor
---

An event names the line of your code that made the dangerous call. `at: "lib/search.ts:14"` is in the finding, with up to three lines that led to it in `via`. There is nothing to turn on, and a call that matches nothing costs what it did.

- In a production build, the line is read from the source map beside the file. Next.js with Turbopack writes them; with webpack, set `experimental.serverSourceMaps`.
- A line that is not known for sure is left out: queries of Prisma, `postgres` and most of Drizzle, `mysql` through a pool, and `fetch` in Next.js have none.
- Slack and Discord messages show it, and `pengesa ai` sends it with the event.
- Files are named from the folder the app was started in. No path of the machine is in an event.
