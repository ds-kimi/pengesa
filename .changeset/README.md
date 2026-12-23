# Changesets

Run `pnpm changeset` to describe a change. Only the published `pengesa` package is versioned; the internal packages are private and bundled into it.

A changeset that is `minor` or `major` comes with a change in [`docs/features.json`](../docs/features.json), which the README and the website are written from. When there is nothing to add there, say why in the changeset: `<!-- Nothing to tell: the reason -->`. `pnpm docs:check` asks for it.

To release: `pnpm changeset version`, the same version in `packages/core/src/version.ts`, then `pnpm docs:release`, which gives the features marked `next` their version.
