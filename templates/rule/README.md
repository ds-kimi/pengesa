# A new rule

The example flags a request that tries to start a PHP Xdebug session
(`XDEBUG_SESSION_START` in the query or an `XDEBUG_SESSION` cookie), a
common scanner probe. Replace it with yours.

1. **Pick the id.** `<group>.<name>`, lower case: `probe.xdebug`. It is
   permanent: users write allow lists against it, so it is never renamed
   or reused. Check `grep -r "id: '" packages/rules/src` for clashes.
2. **Copy `rule.ts`** to `packages/rules/src/<group>/<name>.ts` and add the
   rule to the group's `index.ts` (for a probe, `probeRules` in
   `packages/rules/src/probe/index.ts`).
3. **Keep `level: 'preview'`.** Every new rule ships as preview: it flags
   and blocks only when a user sets it to `'block'`. It is promoted in a
   later release.
4. **Pick the phase.** `request` sees the URL and headers, before the body.
   A rule that reads body values uses `valueRule()` from
   `packages/rules/src/value-rule.ts`, which builds both phases.
5. **Copy `rule.test.ts`** next to the other tests in `packages/rules/test/`
   and fix the import path.
6. **Add corpus cases.** Append the cases of `attacks.json` to
   `corpus/attacks/<group>.json` and those of `benign.json` to
   `corpus/benign/<group>.json`, with the next free ids. The benign cases
   are the ones that matter: requests that look like the attack and are
   not. Then `pnpm vitest run tests/corpus.test.ts`.
7. **Document it.** A line in `docs/limits.md` under the rules section if
   it has a limit a user should know, and a changeset (`pnpm changeset`).

A rule's `reason` is logged and shown in the dashboard: short, plain, and
safe to show (never the whole request).
