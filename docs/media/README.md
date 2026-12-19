# Media

Images and video of pengesa, free to reuse under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) with credit to the
pengesa project. The logo files are in [`brand/`](../../brand/README.md).

Every file here is a recording of the real thing. `pnpm media` builds the
demo shop in [`examples/demo`](../../examples/demo), starts it with pengesa
off and in block mode, sends the requests with `curl`, runs `npx pengesa
init` on a copy of the shop, opens `npx pengesa dashboard` on the events of
the block-mode run in a headless browser, and draws the frames from what
those commands printed. Nothing is typed in afterwards. The port in the
`curl` lines and the timestamps change from one build to the next.

The texts below are written to be copied as they are: the alt text for
screen readers and the caption for under the image.

## `demo.gif`, `demo.mp4`

28 seconds, 16:9. The GIF is 800 px wide and loops; the MP4 is 1280x720.

**Alt text.** A terminal sends a SQL injection to a demo shop with pengesa
off, and the shop answers with two users' password hashes. `npx pengesa
init` sets pengesa up. The same request in block mode gets a 403, and the
shop log says pengesa blocked it at the SQLite query. The local dashboard
lists the blocked events and opens the one for the search, showing the rule,
the reason and the value. An end card shows four attacks exploited with
pengesa off and safe in block mode, with normal traffic going through in
both.

**Caption.** The same SQL injection against a Next.js demo shop, without
pengesa and in block mode. The query never runs, and the event names the
parameter, the value and the reason. A real run, rebuilt by `pnpm media`.

## `demo-vertical.mp4`

The same recording in 9:16 (1080x1920), for reels and shorts. Same alt text
and caption.

## `hero.png`

1280x720. One still that tells the story alone.

**Alt text.** The pengesa logo, the line "Stops attacks at the dangerous
call", the one-sentence description, and a table from a real run of the
demo shop: SQL injection in search, command injection in export, path
traversal in download and SSRF in link preview are each "exploited" with
pengesa off and "safe" in block mode; normal traffic is 5 out of 5 ok in
both.

**Caption.** Four classic attacks on a demo shop, with pengesa off and in
block mode. Normal traffic passes in both. Exploited means the attack got
the secret it was after.

## `dashboard.png`

2560x2000 (1280x1000 at 2x). The local dashboard, `npx pengesa dashboard`,
on the events of the block-mode run.

**Alt text.** The pengesa dashboard: counters for 8 events, 5 blocked, 3
flagged only and 0 errors; a chart of events over time; top rules
(`sqli.sink`, `sqli.request`, `path.sink`, `shell.sink`, `ssrf.request`,
`ssrf.sink`); and a list of events with one opened. The opened event is a
`sqli.sink` block on `GET /api/search`: "SQL injection in a sqlite query
(better-sqlite3): value closes a quoted SQL string", from query parameter
`q`, with the value and an allow-list snippet to copy if it were a false
positive.

**Caption.** The dashboard runs on your machine and reads the events file;
nothing leaves it. Blocked means the dangerous call did not happen. Flagged
means the request layer noted a suspicious value without blocking it.
