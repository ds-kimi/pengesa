# pengesa.dev

The site of pengesa: home page, playground, documentation and blog. Next.js, exported to
plain files. No server, no database, no environment
variable to set.

It is a workspace of its own, with its own lockfile, so that installing the library does
not install the site.

```sh
cd website
pnpm install
pnpm dev                                # http://localhost:3000
pnpm typecheck && pnpm test && pnpm build
pnpm test:built                         # what search engines and agents get from out/
pnpm start                              # serves out/ as a real host would
pnpm budgets                            # Lighthouse and script weight, needs Chrome
```

The look, and the reasons for it, are in [`DESIGN.md`](DESIGN.md). In `pnpm dev`, the page
`/design` shows every part in every state. A file named `page.dev.tsx` is never built.

`pnpm lint` runs the checks of the repository, and needs `pnpm install` at the root too.

The documentation is the one of the repository: `lib/docs` reads `docs/*.md`, and nothing is
copied. `content/docs-nav.json` says which files are published, in which order, with the
sentence that describes each. A link, an anchor or an image that goes nowhere stops the build.

Every page is in one list, `lib/seo/pages.ts`. The titles, the sitemap, the structured data, the
pictures for sharing, `llms.txt` and the Markdown at `<address>.md` all come from it.
[`SEO.md`](SEO.md) says which question each page answers. The date of a page is the day its text last
changed in the history, never the day of the build, so the build needs the whole history.

Each build writes `headers.json`: the headers to send with every answer, and one content security
policy for each page, with the hash of each script written in it. `pnpm start` sends them.
[`AUDIT.md`](AUDIT.md) says what was checked before the first release, and what was found.

Each build writes `changes.json`, a fingerprint of what each address says. This prints which pages
differ between two builds, and tells the search engines that use IndexNow only with `--send` and a
key in `INDEXNOW_KEY`:

```sh
node scripts/indexnow.mjs old-changes.json changes.json
```

The articles are in `content/blog`, one folder each, and
[`content/CONTRIBUTING.md`](content/CONTRIBUTING.md) is for who writes one. An article shows from
09:00 in Paris on its day: the site is built again for that. To see the site as on another day:

```sh
export SITE_BUILD_TIME=2027-01-12T08:01:00Z
pnpm build && pnpm test:built
```

The folder `_example` is what `pnpm post new` copies. It shows in `pnpm dev`, never in the build.

The budgets are in `scripts/budgets/limits.mjs`. The weight of an empty page is in
`scripts/budgets/baseline.json`: run `pnpm budgets:baseline` after an update of Next.
