# From monitor to block

pengesa starts in monitor mode and stays there until you change it. This
is the path from "installed" to "blocking", in the order that keeps
legitimate traffic safe.

## 1. Check the hooks fired

Run the app, use the parts that touch the database, run shell commands,
read files and call other services, then:

```sh
npx pengesa doctor
```

Every hook you rely on should say `active (N calls seen)`. A driver that
says `installed, not yet seen` after you used it was probably bundled into
your server code, where the hook cannot reach it. Wrap the client instead:

```ts
import { guard } from 'pengesa/next'; // or pengesa/node, pengesa/express...
import { Pool } from 'pg';

export const db = guard(new Pool());
```

`doctor` also lists sink calls made with no request attached
(`callsWithoutContext`): background jobs are expected there; a route
handler is not, and means its request was not seen. A job that builds
queries from stored user input (a name, a payload that came from a
request) is checked only when it runs through `guardJob()` and marks that
input with `untrusted()`:

```ts
import { guardJob, untrusted } from 'pengesa/node'; // or pengesa/express...

const weeklyDigest = guardJob('weekly-digest', async () => {
  const { rows } = await db.query('select name from users where digest = true');
  for (const row of untrusted(rows)) {
    // row.name is now checked like a request value at every sink
  }
});
```

A job or request keeps the 1,000 most recent distinct marked texts, so
marking row by row inside the loop keeps the current row checked however
many rows there are. Only plain objects and arrays are walked (a `pg`
result and a `mysql2` `[rows, fields]` pair are unwrapped to their rows);
pass ORM documents as plain data (`.lean()`, `toObject()`). The same
applies to values that did not come from storage: mark a fetched profile
or API response (`untrusted(await res.json())`) and session data
(`untrusted(req.session.filter)`) before building a query from them.
`guardJob()` checks nothing in a process where pengesa was not installed
(`install()` or `--import`); it says so once on stderr.

In production, `doctor` needs `PENGESA_STATUS_FILE` set on the server and
`--status <file>` on the command line.

## 2. Collect events

Keep monitor mode for a few days of real traffic. Write events to a file
so the tools can read them:

```ts
import { stdoutSink } from 'pengesa';
import { fileSink, install } from 'pengesa/node'; // or any adapter

install({ mode: 'monitor' }, { sinks: [stdoutSink(), fileSink()] });
```

Then look:

```sh
npx pengesa dashboard     # http://127.0.0.1:4319
npx pengesa report        # Markdown summary of the last 7 days
```

## 3. Sort the findings

For each rule that reported something, decide whether each event is an
attack or your own traffic.

- **A `.sink` event on your own traffic** (a search box that legitimately
  holds SQL, an admin tool that runs commands) means the value really did
  change the structure of the call. Fix the code if you can, starting from
  the list "lines to fix" of the dashboard or the report: it names the file and
  the line, and [says when it cannot](events-and-dashboard.md#the-line-that-made-the-call). A
  parameterised query passes whatever the value holds. Two common ones are `?ids=1,2,3`
  written into `IN (...)` and `?sort=price desc` into `ORDER BY`: correct them before you block. If the behaviour
  is intended, copy the allow entry the dashboard offers.
- **A `.request` event** is a flag by design. Request rules for injection
  shapes are there so you see who is probing. They block only if you set one to
  `'block'` by name: don't, since a post that quotes an attack looks like one.
- `npx pengesa ai triage` can sort a batch for you, if you want a model to
  read the events. It only suggests ([AI tooling](ai.md)).

## 4. Replay before you switch

Record what you are worried about (a few real requests, your test suite's
traffic, the attacks in `corpus/`) and ask what block mode would do:

```sh
npx pengesa replay recorded.jsonl --mode block
```

A recorded request holds what the client sent, not the query your app builds from it. Add
that call to a case as its `sink` ([format](../../corpus/README.md)), or the rules that
block injections are not tried; `replay` says how many cases lack it.

It uses the running app's config by default and exits with 1 if a case
labelled `benign` would be blocked, so it can gate a deploy in CI.

## 5. Turn blocking on, rule by rule

```ts fragment
pengesa({
  mode: 'block',
  rules: { 'sqli.sink': 'block', 'shell.sink': 'block', 'path.sink': 'block' },
});
```

`mode: 'block'` alone blocks the stable rules only: deny lists, rate
limits, and calls from another site to a `guardAction` or `guardRoute` of Next.js. Detection rules are `preview` and must
each be named. That is deliberate: you switch on what you have watched,
and a new rule in a later release starts as a report. `npx pengesa doctor`
prints this list for the hooks your app has, and warns when the mode is
`block` and no detection rule blocks.

Start with the sink rules for the calls your app makes. They block only
when a request value changes the structure of the call, which is why the
false-positive runs on real apps found none ([benchmarks](../benchmarks.md)).

Leave `fs` for last. Its hook is preview too, and file paths built from
request values are less common.

## 6. If something breaks

```sh
PENGESA_MODE=monitor   # or off
```

Set it and restart: it overrides the config, including per-rule `'block'`
settings, with no code change. The start-up line says
`mode monitor (forced by PENGESA_MODE)`.

The variable is read when pengesa starts. A `.env` that the app reads itself (dotenv) comes
too late for a preload file: set it in the environment, or start with
`node --env-file=.env --import ./pengesa.mjs server.js`. `doctor` warns when `.env` holds it and
the running app did not get it.

## What the client sees

A blocked request gets a 403: JSON (`{"error":"forbidden","code":"PENGESA_BLOCKED"}`)
for API clients, a short HTML page for browsers. The rule id is not in the
answer, so a scanner cannot learn what to work around; it is in the event.
`blockResponse` in the options replaces the answer.

When your own code catches the error a sink throws, or a framework renders
its own error page, the status may differ. The dangerous call still did
not happen. Check for a block with `isBlockedError(error)` or
`error.code === 'PENGESA_BLOCKED'`.
