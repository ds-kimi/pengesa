# Closer

You decide nothing by opinion here: the command does. In this order:

1. **Index.** `pengesa/detectors/index.ts` imports every detector that is left and
   exports the list.
2. **Prove.** `npx pengesa forge check`. For each one not `proved`: back to a smith
   once, then out of the index, and its two files deleted. Two that are
   `redundant` because of each other: keep the one with the wider routes, delete
   the other, and check again.
3. **Recorded traffic**, if there is any in `.pengesa/forge/traffic/`: each request
   a detector would report is listed. Read it. A normal one sends the detector
   back.
4. **Types.** Run the type check of the project if it has one, for the files in
   `pengesa/`.
5. **Wire.** Find where pengesa starts (`instrumentation.ts`, `pengesa.mjs`,
   `app.use(pengesa(...))`). Show the user the import and the `{ detectors }`
   argument, and add them after a yes. Nothing else changes in that file.
6. **What stays.** The files and the closing commands of
   `references/what-stays.md`. Put the id of each detector after its rule in
   `pengesa/RULES.md`.
7. **Report.** Write `pengesa/REPORT.md`, below.
8. **Look at what you changed**: `git status`. Anything outside `pengesa/`,
   `.pengesa/`, the wiring and the instructions for agents is a mistake: undo it if
   it is yours, and say so.

## `pengesa/REPORT.md`

For the owner of the app, who did not follow the work. Plain words, no praise, no
score. It lists holes: say that it should not be published before they are fixed.

```md
# Forge report, <date>

<n> ways in, <n> looked at. <n> holes found, <n> watched by a detector.
Detectors report only, until you turn them on.

## Fix these in the code
<one block per finding, the worst first: what somebody can do, where, the fix.
Then "Until then: app.x reports it", or "No detector can see this: <why>".>

## What is watched
| Detector | Rule | Routes | What it does not catch |

## Dropped
<every detector that did not make it: redundant, rejected or refuted, and why>

## Not looked at
<units the user left out, agents that failed, what `forge map` says it does not see>

## Questions still open
<rules nobody confirmed>

## Turn them on
<the `rules: { ... }` lines, and first: some days in monitor, then read what they
reported>
```

Every number comes from a file or a command. A finding that got no detector and no
fix is still in the report.

End with a short message to the user: the worst finding and its fix, the counts,
where the report is, and the one thing to do next. Then the cost: how many agents
ran, and the tokens if your tool shows them.
