# Contributing

Thank you for helping. The most useful contributions to a security tool
are often the least glamorous: a false positive with the request that
caused it, a bypass with the payload, a framework version that breaks the
install. Issues for all three have a template.

## Setup

Node 22 or later and pnpm 11 (`corepack enable` picks the version from
`package.json`). Docker for the end-to-end tests, which start Postgres,
MySQL and MongoDB.

```sh
pnpm install
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

| Command | What |
|---|---|
| `pnpm test` | Unit tests and the replay corpus |
| `pnpm test:e2e` | Real Next.js, Express, Fastify and Hono apps, real databases (Docker) |
| `pnpm demo` | Packs the package, installs it in the demo shop and attacks it in three modes |
| `pnpm bench`, `pnpm budgets` | Overhead, bundle size and start-up time against their budgets |
| `pnpm docs:sync`, `pnpm docs:check` | Writes the marked parts of the README again; compares the README and the site with the code |
| `pnpm media` | Rebuilds the logo files and the demo recording from a real run |
| `pnpm media brand` | Rebuilds `brand/` alone; `pnpm media brand 02-icons` one folder of it |

All of these run in CI and must pass before a merge.

## How the repository is laid out

[`ARCHITECTURE.md`](ARCHITECTURE.md) follows one request through the code, lists the
packages with what each may import, and says for each kind of change which files to
open, what to copy and which test to run. [`AGENTS.md`](AGENTS.md) is the short version
for coding agents. The site is in [`website/`](website/README.md), with its own
install and its own CI.

## Rules for the code

`pnpm lint` enforces the first four.

- At most **5 functions per file**, **30 lines per function**, **150 lines
  per file** and **5 source files per folder** (not counting `index.ts`).
  Tests, fixtures, the corpus and data-only files are exempt. Past the
  limit, split by responsibility, with names that say what each part does.
  No `utils.ts`.
- **Comments say why, not what.** The reason for a non-obvious choice, the
  constraint behind it (a runtime limit, a spec, a known bypass), what
  would break if it changed. Public API gets a short doc comment: what it
  is for, what it guarantees, when it throws.
- **Zero runtime dependencies** in the published package, and no code
  copied in from elsewhere. Frameworks are optional peer dependencies.
- **Fail open.** An error inside pengesa lets the request through and is
  reported. Nothing in pengesa may break a request by accident.
- **Errors are told apart by `code`**, not by class, since two copies of
  pengesa can be loaded at once. Shared state lives behind
  `globalThis[Symbol.for('pengesa')]` for the same reason.
- **A hook is reported active only after a real call passed through it.**

## A feature is finished when

The list is in [`AGENTS.md`](AGENTS.md#a-feature-is-finished-when), for people too.
[`docs/features.json`](docs/features.json) names every feature and what it is made of in
the code. The README, `llms.txt` and the features page of the site are written from it.

- A part of the README between `<!-- sync:name -->` and `<!-- /sync -->` is written by
  `pnpm docs:sync`. Change its source, not the text. The rest of the page is yours.
- A figure is read from the file that measures it: `scripts/features/marks/figures.ts`
  says where.
- A feature is `next` until it is released, and so is a part added to a released one, which
  goes in `"next": ["name"]`: the README says so. The features page of the site shows the
  list of the last release. `pnpm docs:release`, after `pnpm changeset version`, gives it
  its version. A tag is not published while something is still `next`.
- A changeset that is `minor` or `major` comes with a change in the list, or says why
  not in a comment: `<!-- Nothing to tell: the reason -->`. A fix is asked nothing.

## Adding a rule

Start from [`templates/rule`](templates/rule/README.md). In short: one file
in `packages/rules/src/<group>/`, a permanent id, `level: 'preview'`,
tests, and attack and benign cases in the corpus. The benign cases count
as much as the attacks: requests that look like the attack and are not.

Each rule is explained in `docs/rules/`, on a page of its own or under a
heading of its family: what it saw, attack or false alarm, what to do, and
how to block or allow. A rule for a vulnerability also has a page in
`docs/cve/`. The tests of the site fail when one is missing, and replay
every example.

A rule id is never renamed or reused. A rule ships as `preview` and is
promoted to `stable` in a later release, after it has run against the
corpus and real traffic.

## Adding or changing a detector

The sink detectors (SQL, shell, path, NoSQL, outbound) are held to
evidence their author did not write ([design, D18](docs/design.md)). A
change to one comes with:

- attack and benign corpus cases, and the bypass cases it fixes;
- for SQL, a pass of the differential test against the real engines
  (`pnpm test:e2e`), which asks Postgres, MySQL and SQLite whether the
  value changed the query;
- an entry in [`docs/bypass-log.md`](docs/bypass-log.md) if it closes a
  bypass, and in [`docs/limits.md`](docs/limits.md) if it leaves one open.

## Adding an adapter

Start from [`templates/adapter`](templates/adapter/README.md). An adapter
is a private package that maps the framework's request to what core reads
and applies the decision, plus one line in the exports map. Test it
against the real framework, including a POST that reaches a database and
a block at a sink.

## Adding a corpus case

[`corpus/README.md`](corpus/README.md) describes the format. Append the
case to the right file with the outcome you expect, then:

```sh
pnpm vitest run tests/corpus.test.ts
```

An attack pengesa misses is still worth adding: record it with
`"sink": "allow"` and a note starting `Known miss`. It counts against the
detection rate until someone fixes it.

Say where a payload comes from in `source`. A payload from another
project goes in only if its licence allows it; see
[`docs/research.md`](docs/research.md#external-payload-sets-and-their-licences).

## Writing an article

The blog of the site is open to everybody:
[`website/content/CONTRIBUTING.md`](website/content/CONTRIBUTING.md) says
what fits, and how to go from a clone to a pull request.

## Commits and pull requests

- Small commits, conventional messages: `feat(rules): ...`, `fix(node): ...`.
- `pnpm changeset` for anything a user would notice.
- A pull request that changes what is blocked says so in its description,
  with the corpus numbers before and after.

## Licence

By contributing you agree that your contribution is licensed under
Apache-2.0, as section 5 of the [licence](LICENSE) says. There is no CLA.
The text of an article is under CC BY 4.0.
