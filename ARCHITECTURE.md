# Architecture

Where things are, for people and coding agents who work **on** pengesa. Why they are
that way is in [`docs/design.md`](docs/design.md), and what the parts do for a user in
the [guides](docs/guides/README.md).

A test (`tests/architecture.test.ts`) checks that every path named here exists and that
every package is listed.

## One request, from arrival to verdict

An Express or Next.js app on Node, in the order things happen.

| | Step | File |
|---|---|---|
| 0 | At start-up, an adapter calls `install()`: it validates the config, builds the engine and puts the hooks in place | `packages/node/src/install.ts` |
| 1 | A request reaches the HTTP server. The wrapped `emit` sees it before the framework | `packages/node/src/dispatch/hook.ts` |
| 2 | A context is made for it and kept in `AsyncLocalStorage`; the body is copied as the app reads it | `packages/node/src/dispatch/handle.ts`, `packages/node/src/context/context.ts` |
| 3 | **Request layer.** The request is normalised, then: address lists, rate limits, the rules one phase at a time, attack waves | `packages/core/src/engine/inspect.ts` |
| 4 | The rules come from the pack of the adapter | `packages/rules/src/index.ts` |
| 5 | Each match becomes a finding: off, flag or block, from the level of the rule and the config | `packages/core/src/rules/decision.ts` |
| 6 | A block is answered here, and the framework never sees the request. Else it goes on, inside its context | `packages/node/src/dispatch/layer/inspect.ts`, `packages/node/src/dispatch/respond.ts` |
| 7 | Detectors on `request` run once the body has arrived | `packages/node/src/detectors/request.ts` |
| 8 | The app calls `setUser` or `setTenant` | `packages/node/src/user/set-user.ts`, `packages/node/src/tenant/set-tenant.ts` |
| 9 | **Sink layer.** The app makes a dangerous call, through a function that a hook replaced | `packages/node/src/sinks/sql.ts` for SQL, `packages/node/src/sinks/check.ts` for the others |
| 10 | The request values are looked for in the call, decoded in the usual ways; a request with more than are kept is compared in full, for a bounded time | `packages/node/src/context/candidates.ts`, `packages/core/src/detect/candidates.ts`, `packages/node/src/context/past/compare.ts` |
| 11 | A value that is there is judged: does it change the structure of the call? | `packages/core/src/detect/` |
| 12 | The detectors of the app look at the same call | `packages/node/src/detectors/call.ts` |
| 13 | A match is reported. In block mode the 403 is written, and the hook throws `PENGESA_BLOCKED` in place of the call | `packages/node/src/sinks/report.ts`; the line of the app that made the call: `packages/node/src/sinks/place/caller.ts` |
| 14 | The event goes to the sinks of the config, in the background | `packages/core/src/events/sink.ts` |

At any step, an error inside pengesa goes to `onError` and the request goes on.

On Edge there is no HTTP server to hook and no sink. Steps 3 to 5 run from
`packages/fetch/src/guard.ts`, which the Hono Edge build uses, or from
`packages/next/src/proxy/with-pengesa.ts`. `request` detectors run there too.

Two words mean two things. A **sink** is a dangerous call (`packages/node/src/sinks/`),
and an **event sink** is where events go (`packages/core/src/events/sinks/`). The
**detectors** in `packages/core/src/detect/` are the built-in parsers, and those in
`packages/core/src/detectors/` are the ones an app writes with `defineDetector`.

## Packages

All are private but `pengesa`, which bundles them. What each may import is enforced by
`tests/boundaries.test.ts`.

| Package | What it is | May import |
|---|---|---|
| `packages/core` | engine, parsers, detector API, rate limits, stores, events. No Node builtin | nothing |
| `packages/rules` | the request rules, one file each. No Node builtin | core |
| `packages/node` | hooks on servers, drivers and builtins; context; jobs | core |
| `packages/fetch` | request layer for a server that takes a `Request`. No Node builtin | core, rules |
| `packages/next` | Next.js: `register`, `guardAction`, `guardRoute`, `withPengesa` | core, fetch, node, rules |
| `packages/express` | Express middleware | core, node, rules |
| `packages/fastify` | Fastify plugin | core, node, rules |
| `packages/koa` | Koa middleware | core, node, rules |
| `packages/hono` | Hono middleware, a Node build and an Edge build | core, fetch, node, rules |
| `packages/ai` | prompts, providers and redaction for `pengesa ai` | core |
| `packages/cli` | the command line, dashboard and forge | core, node, rules, ai |
| `packages/pengesa` | the published package: one file per entry point, the exports map, `bin` | all of them |

Around them: `skills/` (Markdown for coding agents, shipped in the package), `corpus/`
(attack and normal requests, replayed by the tests), `templates/` (a rule and an adapter
to copy), `examples/`, `scripts/` (structure limits, budgets, media, forge measures, and
in `scripts/features/` the README and the site compared with the code),
`tests/` (what spans packages, and two apps with planted holes in `tests/forge/`),
`website/` (the site: a workspace of its own, which reads `docs/`, `brand/` and
`packages/core/src/detect/`; its commands are in `website/README.md`).

## Shared state

A bundler can load two copies of pengesa in one process. Both find one state object on
`globalThis`, under `Symbol.for('pengesa')`: `packages/core/src/state.ts`. It holds the
hooks and their counters, and named slots for the rest: the installed runtime and the
context store (`packages/node/src/runtime/runtime.ts`). A module-level variable for
anything two copies must agree on is a bug. For the same reason errors are told apart by
`code` (`packages/core/src/errors.ts`).

`doctor`, `routes` and the dashboard run in another process. They read a file that the
app writes: `packages/node/src/runtime/status.ts`.

## To change X, start here

| To change | Open | Copy | Run |
|---|---|---|---|
| a request rule | `packages/rules/src/`, the folder of its group and its `index.ts` | `templates/rule/README.md` | `packages/rules/test/packs.test.ts`, `tests/corpus.test.ts` |
| how a SQL, shell or path value is judged | `packages/core/src/detect/`, the folder of the language | `packages/core/src/detect/shell/inject.ts` | `packages/core/test/`, `tests/corpus.test.ts`; for SQL also `packages/core/test/differential/postgres.e2e.ts` |
| a sink (files, commands, connections, code), or a new kind | `packages/node/src/sinks/`, its folder; for a new one also `packages/core/src/detect/rules.ts` for its id and `packages/node/src/install.ts` to hook it | `packages/node/src/sinks/code/` | `packages/node/test/code.test.ts` |
| a database driver | `packages/node/src/sinks/db/auto.ts`, `packages/node/src/sinks/db/guard.ts` | `packages/node/src/sinks/db/sqlite3/` | `packages/node/test/sqlite3.test.ts`, `packages/node/test/drivers.test.ts` |
| an adapter | `packages/pengesa/package.json` for its export, `tests/boundaries.test.ts` | `templates/adapter/README.md`, `packages/koa/` | `packages/koa/test/block.test.ts` |
| a detector builder | `packages/core/src/detectors/builders/index.ts`, `packages/pengesa/src/index.ts` | `packages/core/src/detectors/builders/calls/owned.ts` | `packages/core/test/builders.test.ts` |
| the detector API | `packages/core/src/detectors/types.ts`, `packages/core/src/detectors/validate.ts`; where they run on Node: `packages/node/src/detectors/` | | `packages/core/test/detectors.test.ts`, `packages/node/test/detectors/` |
| a config option | `packages/core/src/config/types.ts`, `packages/core/src/config/resolve.ts` | `packages/core/src/waves/config.ts` | `packages/core/test/config.test.ts` |
| an event sink | `packages/core/src/events/sinks/` | `packages/core/src/events/sinks/otlp.ts` | `packages/core/test/event-sinks.test.ts` |
| rate limits, `setUser` | `packages/core/src/ratelimit/`, `packages/core/src/engine/checks.ts`, `packages/node/src/user/` | | `packages/core/test/ratelimit.test.ts`, `packages/node/test/user.test.ts` |
| tenant isolation | `packages/core/src/detect/tenant/` for how a query is read, `packages/core/src/detect/tenant/setting/` for `tenant.setting`; `packages/node/src/tenant/setting/` follows a connection, `packages/node/src/tenant/protection/` asks whether row-level security is on | | `packages/core/test/tenant.test.ts`, `packages/core/test/tenant-setting/`, `packages/node/test/e2e/tenant-setting.e2e.ts` |
| a rate-limit store | `packages/core/src/stores/`, `packages/pengesa/src/stores.ts` | `packages/core/src/stores/kv.ts` | `packages/core/test/stores/` |
| a CLI command | `packages/cli/src/index.ts`, `packages/cli/src/help.ts` | `packages/cli/src/routes/routes.ts` | `packages/cli/test/routes.test.ts`, `tests/docs.test.ts` |
| what `forge map` finds | `packages/cli/src/forge/map/ways/` for ways in, `packages/cli/src/forge/map/calls/` for calls | `packages/cli/src/forge/map/ways/jobs.ts`, `packages/cli/src/forge/map/ways/tools/` | `packages/cli/test/forge/map.test.ts`, `packages/cli/test/forge/map-tools.test.ts` |
| what counts as a check of the caller | `packages/cli/src/forge/map/calls/auth.ts` for the guess, `packages/cli/src/forge/map/calls/named.ts` and `packages/cli/src/forge/settings.ts` for the names an app gives | | `packages/cli/test/forge/map-named.test.ts` |
| how `forge check` proves | `packages/cli/src/forge/check/prove.ts`, `packages/cli/src/forge/check/source/` | | `packages/cli/test/forge/check/proof.test.ts` |
| `--changed` and the lock | `packages/cli/src/forge/lock/` | | `packages/cli/test/forge/lock.test.ts` |
| the forge report | `packages/cli/src/forge/report/` | | `packages/cli/test/forge/report.test.ts` |
| the skills | `skills/`, `packages/cli/src/skills/` | `skills/pengesa-code/SKILL.md` | `packages/cli/test/skills/` |
| the dashboard | `packages/cli/src/dashboard/view/`, `packages/cli/src/dashboard/server/` | `packages/cli/src/dashboard/view/running/routes.ts` | `packages/cli/test/dashboard/` |
| `pengesa ai` | `packages/ai/src/tasks/`, `packages/ai/src/redact/` | `packages/ai/src/tasks/explain.ts` | `packages/ai/test/tasks.test.ts` |
| the corpus | `corpus/README.md` | `corpus/attacks/sqli.json`, `corpus/benign/sqli.json` | `tests/corpus.test.ts` |
| what something costs | `packages/node/bench/`, `packages/core/bench/`, `scripts/budgets/` | | `pnpm bench`, `pnpm budgets` |
| a page of the docs | `docs/guides/`, `docs/reference/` | `docs/guides/recipes.md` | `tests/docs.test.ts` |
| the page of a rule or a vulnerability | `docs/rules/`, `docs/cve/` | `docs/rules/sqli.sink.md` | `website/test/reference/` |
| an article of the blog | `website/content/CONTRIBUTING.md`, `website/lib/blog/` | `website/content/blog/_example/` | `website/test/blog/` |

An AI reviewer at run time was built, measured, and left out because it held too many
ordinary visitors: [the numbers](docs/benchmarks.md), and D11 in the design. There is
nothing of it in the code.

Run one test file with `pnpm vitest run <file>`. Files that end in `.e2e.ts` start real
frameworks and databases and need Docker:
`pnpm vitest run -c vitest.e2e.config.ts <file>`.
