# pengesa.dev

The site of pengesa: home page, playground, documentation and blog. Next.js, exported to
plain files. No server, no database, no environment variable.

It is a workspace of its own, with its own lockfile, so that installing the library does
not install the site.

```sh
cd website
pnpm install
pnpm dev                                # http://localhost:3000
pnpm typecheck && pnpm test && pnpm build
pnpm start                              # serves out/ as a real host would
pnpm budgets                            # Lighthouse and script weight, needs Chrome
```

The look, and the reasons for it, are in [`DESIGN.md`](DESIGN.md). In `pnpm dev`, the page
`/design` shows every part in every state. A file named `page.dev.tsx` is never built.

`pnpm lint` runs the checks of the repository, and needs `pnpm install` at the root too.

The documentation is the one of the repository: `lib/docs` reads `docs/*.md`, and nothing is
copied. `content/docs-nav.json` says which files are published, in which order, with the
sentence that describes each. A link, an anchor or an image that goes nowhere stops the build.
Each page is also served as Markdown, at its address with `.md` at the end.

The articles are in `content/blog`, one folder each, and
[`content/CONTRIBUTING.md`](content/CONTRIBUTING.md) is for who writes one. An article shows from
09:00 in Paris on its day: the site is built again for that. To see the site as on another day:

```sh
SITE_BUILD_TIME=2027-01-12T08:01:00Z pnpm build
```

The folder `_example` is what `pnpm post new` copies. It shows in `pnpm dev`, never in the build.

The budgets are in `scripts/budgets/limits.mjs`. The weight of an empty page is in
`scripts/budgets/baseline.json`: run `pnpm budgets:baseline` after an update of Next.
