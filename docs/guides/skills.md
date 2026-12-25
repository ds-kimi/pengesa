# Skills for your coding agent

pengesa ships five skills: Markdown files that tell a coding agent how to set it up,
write [detectors](detectors.md) for your app, prove them, and keep them up to date.
Claude Code, Codex, Cursor and OpenCode read them. pengesa itself calls no model,
and what runs in production is plain code in your repository.

```sh
npx pengesa skills
```

It shows what it would copy and asks first. `npx skills add ds-kimi/pengesa`
installs the same files. Then tell your agent what you want:

| You say | Skill | It costs |
|---|---|---|
| "Set pengesa up in this app" | `pengesa-setup` | one agent, one session, a few questions to you |
| "Forge detectors for this app" | `pengesa-forge` | several agents, [see below](#what-a-forge-costs) |
| nothing: it is picked when a route or a query changes | `pengesa-code` | one agent, a few minutes on top of the change |
| "Review this pull request for pengesa" | `pengesa-review` | one agent, about the size of the diff |
| "What is this event?", with the log line | `pengesa-respond` | one agent, one session |

## Which one to start with

- **The app exists.** `pengesa-setup`, then `pengesa-forge` once. After that,
  `pengesa-code` keeps up with your changes.
- **The app is new.** `pengesa-setup` alone. It asks who the users are, what belongs
  to whom and what must never come from the browser, and writes your answers down.

## What each one writes, and never touches

| Skill | Writes | Asks before |
|---|---|---|
| `pengesa-setup` | the `pengesa` dependency, the entry file, `pengesa/RULES.md` | every line outside `pengesa/`, such as the one that calls `setUser` |
| `pengesa-forge` | `pengesa/RULES.md`, `pengesa/detectors/`, `pengesa/forge.json`, `pengesa/map.lock.json`, `pengesa/REPORT.md`, working files in `.pengesa/` | starting its agents; your rules, before they become detectors; the lines that load the detectors |
| `pengesa-code` | one detector and its cases, or a reason in `map.lock.json` why none is needed | adding a rule the app did not have |
| `pengesa-review` | nothing: it reports | making the changes it proposes |
| `pengesa-respond` | a detector and its cases | changing your code: it shows the fix |

None of them, whatever they find:

- changes the code of your app by itself. A hole is reported with its fix, and the
  detector is the net under it;
- sends a request to a running or remote app;
- turns a detector on. Each one starts by reporting only;
- keeps a detector that `npx pengesa forge check` does not prove;
- loosens a detector, a case or a rule to get a check to pass.

They are instructions, and an agent can fail to follow one. The proof and
[`forge check --changed`](forge.md#be-asked-about-what-changes) are commands: they
hold whatever the agent did. Read a detector like any other code, in
[this order](forge.md#read-one-in-review).

`REPORT.md` lists the holes that are still open. Do not publish it before they are
fixed.

## What a forge costs

It says how many agents and about how many tokens before it starts, and waits for
your yes. You can give it a part of the app only. What it took on three apps, at
list price, with one model:

| App | Time | Cost |
|---|---|---|
| A shop with 22 ways in | 10 and 20 min | 6.00 and 11.17 USD |
| A clinic | 14 min | 7.38 USD |
| Umami, 67 of its 278 ways in | 17 min | 10.71 USD |

`pengesa-code` took 1.5 to 2.6 minutes and 0.66 to 1.03 USD for a small feature, the
feature included. What the agents found and missed is in
[forge results](../forge-results.md): on the app kept aside until the end, 6 of 10
planted attacks were stopped.

## The block in `AGENTS.md` or `CLAUDE.md`

```sh
npx pengesa skills --instructions
```

Once `pengesa/RULES.md` exists, which `pengesa-setup` and `pengesa-forge` write, this adds a
few lines, between `<!-- pengesa:start -->` and `<!-- pengesa:end -->`,
that have every agent read `pengesa/RULES.md` before it changes a route and finish
with `npx pengesa forge check --changed`. It is shown to you and written after a
yes. Running it again brings the block up to date, and the rest of the file is not
touched. In the four runs that were measured it made no difference: the agent
picked the skill by itself each time.

This block is for an app that uses pengesa. The [`AGENTS.md`](../../AGENTS.md) at the root
of the pengesa repository is another thing: it is for work on pengesa itself.

`npx pengesa skills --remove` takes out the block and the skills. `pengesa/`, your
rules and your detectors, stays.

## Without sub-agents

`pengesa-forge` works with a tool that runs one agent at a time. It plays the roles
(scout, reader, smith, challenger, closer) one after the other, with its state in
`.pengesa/forge/`, so a run that stopped goes on where it was. It takes longer, and
the challenge is weaker: the one who looks for the mistake is the one who made it.

## Without any AI

Everything the skills do, you can do by hand with the same commands: `forge map`
to see where to look, a [recipe](recipes.md) to start from, `forge check` to prove
it, `--changed` in CI. [Forge](forge.md#follow-it-once) goes through it once.
