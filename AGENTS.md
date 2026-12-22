# Working on pengesa

pengesa is a security layer that runs inside a Node web app and stops attacks at the
dangerous call: the query, the command, the file, the connection. This is its
repository: a pnpm workspace whose packages are bundled into one, `pengesa`.

This file is for work **on** pengesa. The block that `npx pengesa skills --instructions`
writes into an `AGENTS.md` is another thing: it is for apps that **use** it.

- Where things are, and where to start a change: [`ARCHITECTURE.md`](ARCHITECTURE.md)
- How to contribute a rule, a parser, an adapter or a corpus case: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- The site, in `website/`, with its own install and commands: [`website/README.md`](website/README.md)
- Why it is built this way: [`docs/design.md`](docs/design.md). What it misses: [`docs/limits.md`](docs/limits.md)

## Commands

```sh
pnpm install
pnpm typecheck && pnpm lint && pnpm test && pnpm build   # before every merge
pnpm vitest run <file>                                   # one test file
pnpm vitest run -c vitest.e2e.config.ts <file>           # one end-to-end file, needs Docker
pnpm bench && pnpm budgets                               # after a change on a path that every request, call or file takes
```

A busy machine makes tests fail: inspection gives up after 20 ms and lets the request
through. Run a failing file alone before you look for a bug.

## What breaks the build

- 5 functions a file, 30 lines a function, 150 lines a file, 5 source files a folder.
  Split by what each part does. No `utils.ts`, no comment that turns a check off.
- A Node builtin in `packages/core`, `packages/rules` or `packages/fetch`; an import
  between packages that `tests/boundaries.test.ts` does not allow.
- A path in `ARCHITECTURE.md` that is gone; an export, option or rule id that is not in
  `docs/reference/`; a recipe that `forge check` does not prove.

## A feature is finished when

- it has its code, its tests and its guide, and `docs/features.json` has it: a new entry
  with `"since": "next"`, or the new option, rule... in the entry it belongs to and in its `next`;
- `pnpm docs:sync` wrote the README again, and `pnpm docs:check` passes (seconds; it says what to correct);
- `pnpm changeset` tells it, and you looked at the page of the site that changed.

## What a review sends back

- A runtime dependency, or code copied from another project.
- A comment that says what the code does. Say why: the limit, the bypass, the constraint.
- Something in pengesa that can break a request. It fails open and reports to `onError`.
- A hook called active before a real call went through it.
- State shared outside `globalThis[Symbol.for('pengesa')]`, or `instanceof` on an error.
- A number in the docs that no file in the repository measures. Text between `<!-- sync -->` marks changed by hand.

## Never

- Loosen a test, a limit, a budget or a corpus case to get to green.
- Change a default away from monitor, or promote a rule to `stable` in passing.
- Rename or reuse a rule id, or give a built-in rule one that starts with `app.`.
- Hide a miss. A bypass goes in `docs/bypass-log.md`, one that stays open in `docs/limits.md`.
- Run an attack anywhere but against the test apps, on localhost.
