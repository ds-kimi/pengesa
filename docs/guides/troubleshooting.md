# Troubleshooting

`npx pengesa doctor`, run in the folder of the app while it runs, answers most of
what follows. It says which hooks saw a real call, what ran outside a request, and
which detectors work.

## Nothing is reported

- **Nothing attacked it.** Normal use gives no events. Send something that should be
  noticed: open `/.env` on your app. A `probe.dotenv` event must appear on stdout.
- **Only the sink layer runs.** With the `pengesa.mjs` that `init` writes, `/.env` is not
  reported: that file runs [no request rule](express.md#or-with-a-preload-file) unless the
  app mounts the adapter too, and `doctor` says `no request rules`. Dangerous calls are
  still checked.
- **pengesa did not start.** The app prints one line that begins with
  `[pengesa] mode` when it does. On Next.js, `instrumentation.ts` must be at the root,
  or in `src/` when the app is there. Elsewhere, `node --import ./pengesa.mjs` must be
  in the command that starts the app, in production too.
- **A function was taken before.** In CommonJS, `const { readFile } = require('fs')` above the
  call of pengesa keeps the function that nothing checks. The start-up line names the file:
  call pengesa above it, or use the preload file. In a file loaded with
  `import`, `const read = promisify(fs.readFile)` at the top does the same and no line
  names it. Only the preload file rules it out.
- **It is off.** The line says `mode off`, or `(forced by PENGESA_MODE)`.
- **The driver was bundled.** `doctor` says `installed, not yet seen` for a driver you
  just used. Wrap the client with `guard()`, or keep the driver
  [out of the bundle](next.md#bundled-database-drivers).
- **The events go elsewhere.** With `sinks` in the options, stdout is only used when
  `stdoutSink()` is in the list.
- **The value was bound.** An attack in a parameterised query is only text. There is
  nothing to report at the call, which is what you want.

## The dashboard or the report is empty

Both read `.pengesa/events.jsonl`, which is written by
[`fileSink()`](events-and-dashboard.md#where-events-go) and by nothing else. Add it to
`sinks`, or name a saved log: `npx pengesa dashboard app.log`.

## `doctor` finds no running app

In production nothing is written for it unless `PENGESA_STATUS_FILE` is set on the
server. Give the same path to `doctor --status`.

## A detector of mine reports nothing

- It is not in the list given to pengesa. `doctor` says how many detectors run.
- Its `routes` do not match. They name the path the client asks for, not the one after
  a rewrite.
- It is `on: 'sql'` and the driver is not hooked: see above.
- It failed twenty times without ever working and was switched off. `doctor` says so,
  and the reason was logged.

## `setUser` is missing

The reason of the event says `no user is set (setUser)`, for a user who is signed in.
`ownedBy` compares with the id given to [`setUser`](configuration.md#naming-the-user):

- call it where the session is read, before the first query on the table;
- `await` it;
- give it the id that is in the column. Compared as text, `7` and `'7'` are the same;
  an email and a number are not.

On a route that is open to everybody there is no user to set: leave it out of `routes`.

## `forge check` says `redundant`

Every attack in the cases is refused without this detector. The reason names what
refuses it.

- A built-in rule: turn that rule on, `rules: { 'sqli.sink': 'block' }`, and delete the
  detector.
- Another detector of yours: one rule is one detector. Keep one, with the routes of
  both.
- The attacks are the wrong ones. If your rule is about who owns a row and the attack
  holds `' OR 1=1`, the injection is what was caught. Write the attack without it.

## `forge check` says `rejected`

| The reason | What to do |
|---|---|
| `attack "..." is not caught` | The detector misses it. When it goes on with `its routes do not match`, compare `url` and `routes` |
| the same for every case, with a hint about the dialect | The queries are not written for Postgres: add `dialect: 'sqlite'` or `'mysql'` to each `call` |
| `normal case "..." is caught` | It would stop a real user. Correct the detector; do not take the case out |
| fewer than 2 attacks or 5 normal cases | Cases that say the same count once, and a normal case counts when it reaches the check |
| `no cases` | The file is `<name>.cases.ts`, next to `<name>.ts` |
| `a check must be synchronous`, `reaches outside the check`, `only pengesa and files next to it` | A detector [only computes](forge.md#prove-a-detector). What it needs from outside is written in the file |
| `does not load` | The message of Node follows. TypeScript needs [Node 22.18](forge.md#typescript) |

## `forge check --changed` fails on a route I did not touch

It calls something that changed: a shared query, a helper that lost a check. The line
says which call. Answer for it, or run `npx pengesa forge map --lock` after you looked
at the whole app.

## A normal user was blocked

- By a detector of yours, an `app.` rule: [when one blocks a real
  user](forge.md#when-one-blocks-a-real-user).
- By a built-in rule: set that rule to `'monitor'` and restart, or use the
  [kill switch](monitor-to-block.md#6-if-something-breaks). Then
  [allow it on that path](configuration.md#allow-entries-for-false-positives), and
  open a "False positive" issue: a sink rule that stops a call that is not an attack is
  a bug.

## A route answers 500 where I expected 403

The call was stopped, and your code or the framework turned the error into its own
answer. See [what the client sees](monitor-to-block.md#what-the-client-sees); Express
needs [`pengesaErrors()`](express.md) after the routes, and Hono needs it in `onError`.
In Next.js, every page of a module that was blocked while it loaded answers 500 until
the next start: [where detectors run](detectors.md#where-they-run).
