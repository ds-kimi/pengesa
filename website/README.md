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

The budgets are in `scripts/budgets/limits.mjs`. The weight of an empty page is in
`scripts/budgets/baseline.json`: run `pnpm budgets:baseline` after an update of Next.
