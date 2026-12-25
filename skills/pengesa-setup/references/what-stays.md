# What stays in the repository

The same files whether the app is new or ten years old. All of them are
committed, and all of them belong to the user.

| | |
|---|---|
| `pengesa/RULES.md` | the rules of the app in plain words, confirmed by the user |
| `pengesa/detectors/` | detectors, their cases, and the `index` the app loads |
| `pengesa/forge.json` | the names of the app's own checks of the caller, if it has any |
| `pengesa/map.lock.json` | the ways into the app as they are now, without source |
| a block in `AGENTS.md` or `CLAUDE.md` | has every coding agent read the rules first |

`.pengesa/` holds working files. It is not committed.

## `pengesa/RULES.md`

Read on every task, so under 60 lines. One rule is one sentence that somebody
who sells the product would understand and could say is wrong. After it comes the
detector that watches it, if there is one.

```md
# Rules of this app

What must stay true, whatever the code does. Read this before you change a
route, a server action, a job or a query. Confirmed by the owner on 2026-01-31.

## Who

- Visitor: not signed in. Reads the catalogue.
- Member: signed in, `requireMember()` in `lib/session.ts`. Sees their own bookings.
- Staff: `role = 'staff'`, `requireStaff()`. Sees all bookings of their branch.

## Rules

1. A booking is read and changed by the member who made it, and by staff. (app.booking-owner)
2. The server computes the price of a booking. The client never sends it. (app.booking-price)
3. A gift code is used once, by anybody. (app.gift-code-once)
4. Only staff see the phone number of a member. (code only: a detector does not see answers)

## Not decided

- May a member cancel after the start of the stay?
```

- Only what the user confirmed goes under "Rules". A guess goes under "Not
  decided", as a question.
- No secret, no customer data, no list of holes: this file may become public.

## `pengesa/detectors/index.ts`

Exists from the first day, so that the app is wired once and never again:

```ts
export default [];
```

`index.js` in a JavaScript app. The app loads it where pengesa starts, next to
the config: `import detectors from './pengesa/detectors';` then
`pengesa(config, { detectors })`. Under plain Node, without a bundler, write the
file in full, here and inside the index: `./pengesa/detectors/index.ts`. If
`package.json` also says `"type": "commonjs"`, which `npm init` writes, name the
files `.mjs` or `.mts`: Node does not read `import` in the others.

## The closing commands

```sh
npx pengesa forge check
npx pengesa forge map --lock
npx pengesa skills --instructions --dry-run
```

The first must end without a failure. The second takes the code as it is now as
the base for later questions. The third prints a block of a few lines and the
file it goes into. Show both to the user. After a yes:

```sh
npx pengesa skills --instructions --yes
```

Then offer, and do not do unasked, one line for CI:
`npx pengesa forge check && npx pengesa forge check --changed`.
