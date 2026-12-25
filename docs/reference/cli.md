# Command line

`npx pengesa <command>`, run in the folder of the app. `npx pengesa <command> --help`
prints the same options. Nothing here needs an account, and nothing is sent anywhere
except by `ai`, which you run yourself.

**Exit codes.** 0 when the command did its work, 1 when it could not: an unknown
command or option, a missing file, a bad config. The commands that answer a question
also exit with 1 when the answer is no; the table says when.

| Command | What it does | Also exits with 1 |
|---|---|---|
| [`init`](#init) | sets pengesa up, in monitor mode | |
| [`doctor`](#doctor) | checks versions, hooks and settings | something needs fixing |
| [`replay`](#replay) | says what recorded requests would do | a request labelled `benign` would be blocked |
| [`dashboard`](#dashboard) | shows events live on a local page | |
| [`report`](#report) | writes a summary of a period | |
| [`routes`](#routes) | lists what each route reached | |
| [`forge map`](#forge-map) | lists the ways into the app | |
| [`forge check`](#forge-check) | proves the detectors of the app | one in use is not proved; with `--changed`, a change has no answer |
| [`forge report`](#forge-report) | writes a page about both, to share | |
| [`skills`](#skills) | copies the skills for coding agents | nobody to ask and no `--yes` |
| [`ai`](#ai) | asks a model about events | |
| `help`, `version` | prints the help of a command (`pengesa help init`), or the version | |

`-h` and `--help`, `-v` and `--version` work too.

## init

`pengesa init [--dry-run] [--edge | --no-edge]`

Finds the framework and writes the entry file it needs. It never edits a file that
exists: it prints the lines to add. Safe to run twice.

| Option | |
|---|---|
| `--dry-run` | print what would be written, write nothing |
| `--edge` | also write `proxy.ts` or `middleware.ts`, for a function host or Edge |
| `--no-edge` | do not, even when a Vercel or Cloudflare config is found |

Guides: [quick start](../../README.md#quick-start), [Next.js](../guides/next.md).

## doctor

`pengesa doctor [--status <file>]`

| Option | |
|---|---|
| `--status <file>` | status file of the running app. Default: the one a development server writes for this folder, or `PENGESA_STATUS_FILE` |

It says which detection rules block and which only report, and prints the
lines to paste. Mode `block` with no detection rule set to `'block'` is a
warning, on the start-up line and the dashboard as well. It also names what is set and does
nothing here: a rule that no hook asks, `tenant` or `deny.users` when no request named
anybody, a database client that pengesa has no hook for, a path that no request took yet, a script that
starts the app without the preload file.

Guide: [check the hooks fired](../guides/monitor-to-block.md#1-check-the-hooks-fired).

## replay

`pengesa replay <file or folder> [options]`

Takes `.json`, `.jsonl` or a folder of them, in the format of
[the corpus](../../corpus/README.md).

| Option | |
|---|---|
| `--config <file>` | JSON, or a module that exports the config. Default: the one of the running app, else the defaults |
| `--mode <mode>` | `block` (default) or `monitor` |
| `--json` | one result per case, as JSON |
| `--all` | every case, not the first 20 of each kind |

Guide: [replay before you switch](../guides/monitor-to-block.md#4-replay-before-you-switch).

## dashboard

`pengesa dashboard [files...] [options]`

Reads `.pengesa/events.jsonl`, or the files you name. Listens on 127.0.0.1 only.

| Option | |
|---|---|
| `--port <port>` | default 4319; 0 picks a free one |
| `--ingest` | also accept events from `webhookSink()` on `/ingest` |
| `--secret <secret>` | what `/ingest` asks for. Default: `PENGESA_DASHBOARD_SECRET`, else a new random one |

Guide: [dashboard](../guides/events-and-dashboard.md#dashboard).

## report

`pengesa report [files...] [options]`

| Option | |
|---|---|
| `--since <time>` | `30m`, `24h`, `7d`, `2w` or a date. Default `7d` |
| `--until <time>` | the same forms. Default now |
| `--out <file>` | write it there instead of stdout |

Guide: [report](../guides/events-and-dashboard.md#report).

## routes

`pengesa routes [options]`

| Option | |
|---|---|
| `--shapes` | also the query shapes and the hosts of each route |
| `--status <file>` | as for `doctor` |
| `--json` | as JSON, shapes and hosts included |

Guide: [routes](../guides/events-and-dashboard.md#routes).

## forge map

`pengesa forge map [options]`

Reads the code, runs nothing, needs no set-up. Writes `.pengesa/forge/map.json`.

| Option | |
|---|---|
| `--all` | every way in, not only the first to look at |
| `--json`, `--markdown` | the whole map in that form |
| `--no-write` | do not write `map.json` |
| `--units`, `--unit <id>` | the map cut into pieces for agents, or one piece |
| `--lock` | take the code as it is as the base, in `pengesa/map.lock.json` |
| `--changed` | the ways in that are new or changed since. Loads your detectors |
| `--none <way in>` | record that it needs no detector. Needs `--reason` |
| `--reason <text>` | why, in one sentence |

It reads `pengesa/forge.json` when there is one: `checks` lists the functions of the app
that refuse a caller, by name. `forge check --changed` and `forge report` go by it too.

Guides: [the map](../guides/forge.md#see-what-your-app-exposes),
[your own checks](../guides/forge.md#name-your-own-checks),
[changes](../guides/forge.md#be-asked-about-what-changes).

## forge check

`pengesa forge check [options]`

| Option | |
|---|---|
| `--changed` | only the detectors that watch what changed since `pengesa/map.lock.json` |
| `--traffic <file or folder>` | recorded requests. Default `.pengesa/forge/traffic/` |
| `--config <file>` | for its `tenant` setting. Default: the one of the running app |
| `--json` | the results as JSON |

Guide: [prove a detector](../guides/forge.md#prove-a-detector).

## forge report

`pengesa forge report [options]`

| Option | |
|---|---|
| `--out <folder>` | default `.pengesa/forge/` |
| `--name <text>` | name of the app on the page. Default: the one in `package.json` |
| `--details` | also the routes and the code. For your team, not to publish |
| `--traffic`, `--config` | as for `forge check` |

Guide: [share what you did](../guides/forge.md#share-what-you-did).

## skills

`pengesa skills [options]`

| Option | |
|---|---|
| `--instructions` | only the block in `AGENTS.md` or `CLAUDE.md` |
| `--remove` | take the skills and the block out. `pengesa/` stays |
| `--dir <folder>` | copy to this folder instead of `.claude/skills` and `.agents/skills` |
| `--yes` | do not ask |
| `--dry-run` | show what would be written, write nothing |

Guide: [skills](../guides/skills.md).

## ai

`pengesa ai <explain | triage | suggest | report> [files...] [options]`

| Option | |
|---|---|
| `--since <time>` | as for `report` |
| `--event <n>` | for `explain` and `suggest`; 1, the default, is the newest |
| `--limit <n>` | for `triage`: how many flagged events are sent, 1 to 200. Default 50 |
| `--provider <name>` | `anthropic`, `openai` or `ollama`. Default: `PENGESA_AI_PROVIDER`, else the one whose key is set |
| `--model <id>` | default `PENGESA_AI_MODEL`. Required for `openai` and `ollama` |
| `--base-url <url>` | another endpoint for the same API. Default `PENGESA_AI_BASE_URL` |
| `--dry-run` | print the request, send nothing |

Guide: [AI tooling](../guides/ai.md).
