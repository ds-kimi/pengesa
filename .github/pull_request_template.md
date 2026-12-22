## What and why

## Checklist

- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass
- [ ] Rule or detector changes come with attack and benign corpus cases
- [ ] New rules ship as `preview`; no rule id was renamed or reused
- [ ] Nothing new blocks in `monitor` mode, and errors fail open
- [ ] No new runtime dependency in the published package
- [ ] A new feature is finished as [`AGENTS.md`](https://github.com/ds-kimi/pengesa/blob/main/AGENTS.md#a-feature-is-finished-when) says, and `pnpm docs:check` passes
- [ ] A changeset is added if users will notice the change (`pnpm changeset`)
