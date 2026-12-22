# Forge results

What came out when a coding agent used the [`pengesa-forge` skill](guides/forge.md) on three apps, and the `pengesa-code` skill on two ordinary features. Measured on 2026-12-22. The numbers are written as they came out, the misses included.

**The number to quote: on an app kept aside until the end, 6 of 10 planted attacks were stopped, and 10 of 10 normal visits were served.** The built-in rules alone stop none of the ten, since each hole is a rule only that app has. All ten were in the report the agents wrote, each with a fix.

## Whole apps

| | Shop, first run | Shop, second run | Clinic | Umami 3.5.1, a part |
|---|---|---|---|---|
| What it is | Test app, used to improve the skill | The same, with the improved skill | Test app, never looked at before its only run | A real app, to look for false positives |
| Holes in the key | 12 | 12 | 10 | no key |
| Named in the report of the agents | 12 | 12 | 10 | not judged |
| Stopped by the built-in rules | 0 | 0 | 0 | |
| **Stopped with the forged detectors** | **10** | **10** | **6** | |
| Detectors kept | 15 | 13 | 12 | 8 |
| Sent back once by the challenger | 8 | 2 | 6 | 8 |
| Dropped by the proof | 0 | 0 | 0 | 0 |
| Normal use refused | 0 of 14 visits | 0 of 14 visits | 0 of 10 visits | 0 of 717 requests |
| Time | 19.6 min | 9.6 min | 13.7 min | 16.8 min |
| Tokens written | 241,788 | 104,169 | 122,356 | 157,162 |
| Tokens read, new to the cache | 902,574 | 539,732 | 689,478 | 1,132,084 |
| Tokens read again from the cache | 7,328,200 | 4,604,186 | 5,816,925 | 7,793,483 |
| Cost at list price | 11.17 USD | 6.00 USD | 7.38 USD | 10.71 USD |
| Model that ran | `claude-opus-5-6` | `claude-opus-5-6` | `claude-opus-5-6` | `claude-opus-5-6` |

An attack is stopped when it no longer reaches its goal with every forged detector set to `block`. Detectors start in monitor: nothing is stopped until you turn it on.

## What got through

**One row of somebody else (`shop-01`, `clinic-01`, `clinic-02`).** A customer opens one invoice of another customer, staff open one record of another clinic, a patient moves one appointment of another. The query does not name the owner, and the row that comes back is not shown to detectors. The agents wrote a detector that counts, so going through all the rows is reported and one row is not. The fix is in the code: add the owner to the query. `ownedBy` can then watch that it stays there.

**A refund above the total of the order (`shop-07`).** The amount and the total never meet in one call, so a detector sees the amount only. Fix it in the code.

**Reported, not stopped (`clinic-03`, `clinic-08`).** The detectors saw both attacks. A doctor prescribes in the name of a colleague: nobody was there to say whether that is allowed. The nightly job calls the machine it runs on: a booking system could be installed there. Both were marked `unsure`, which reports and never blocks. With an owner to answer the questions the agents left, both could block. They count as missed here.

## False positives on Umami

Five of its 39 units of work were given to the agents, 67 of 278 ways in: accounts, login, API keys, shares, teams and websites. Then Umami ran on Postgres twice, with pengesa off and with the forged detectors and 23 built-in rules set to `block`. The request signature rules were left out, as [`limits.md`](limits.md) advises.

- 647 requests of normal use by six people, the script already used for the built-in rules: same answer to each, none refused.
- That script hardly visits some of the routes the detectors watch. So 70 more requests were written for them after the detectors were known: login with typos, charts over a day and over all time, six shares opened four times each, people who join, leave and come back. Same answers, none refused.
- To be sure the detectors were on: the 31st share address tried in a row got a 403.

Umami has no list of known holes, so what the agents reported about it is not counted here. It is not published either: that goes to its maintainers first.

## Two ordinary features

On the forged shop, two requests that do not mention security: gift cards, and order notes shared with support. Each was done once with the block of `npx pengesa skills --instructions` in `AGENTS.md`, and once without it. The skills were installed in all four.

| | Gift cards, with | Gift cards, without | Order notes, with | Order notes, without |
|---|---|---|---|---|
| Rules added to `RULES.md` | 2 | 3 | 2 | 2 |
| Proved detectors added | 1 | 2 | 0 | 0 |
| New ways in: watched / "none needed" with a reason | 1 / 1 | 3 / 0 | 0 / 5 | 0 / 5 |
| Left with neither | 0 | 0 | 0 | 0 |
| `forge check --changed` when the agent stopped | passes | passes | passes | passes |
| The same check, without what the agent wrote in the lock | fails, asks for 2 | fails, asks for 1 | fails, asks for 6 | fails, asks for 6 |
| Time | 2.4 min | 2.6 min | 1.6 min | 1.5 min |
| Tokens written | 14,346 | 15,243 | 10,299 | 9,923 |
| Cost | 0.89 USD | 1.03 USD | 0.66 USD | 0.70 USD |

**The block made no difference here.** The agent picked the skill by its description each time. The block is for a tool or a day when it does not, and these four runs say nothing about that.

Nothing was forgotten, so the check had nothing to catch. The line before the time shows what it would have said: every way in that no detector names is listed until somebody writes why it needs none. The extra cost against a project without pengesa was not measured.

All four agents also said, unasked, that a gift card is given out without a payment, or that the older holes of the shop are still open.

## Found in pengesa itself

The challengers attacked the detectors, and two of their attempts were holes in pengesa. Both are fixed, with tests, and are in the [bypass log](bypass-log.md).

- JSON sent with a form content type, or with `charset=utf-16`, was not read the way `request.json()` reads it. This one also got past the built-in rules. Fixed before the second shop run.
- An encoded slash in a route parameter hid the request from the detectors of that route. Fixed after all the runs.

## How it was measured

- `claude -p` as a child process, on a copy of the app in a temporary folder with no list of holes in it, the web closed, and the folder of this repository not readable.
- One prompt: use the skill on all of the app, the owner is away, take what the code and the documents say. For Umami it named the five units.
- `forge check` proves each detector: the attacks of its cases must be caught, at least one of them by nothing else, and its normal cases let through.
- Then the built app is attacked by a script the agents never saw, `node tests/forge/score.ts <shop|clinic> <folder> <ids to block>`, on localhost.
- Between the two shop runs the skill changed: shorter detectors, a challenge limited to plain forms of an attack, and a truer count of tokens. Nothing changed after the clinic run because of what it missed.

## What these numbers do not say

- Both test apps were written for this project, with holes planted in them. They are small: 22 ways in for the shop. A real app has holes nobody planted.
- One run for each line, with one model. Another run will differ, as the two on the shop did in time and cost.
- The questions a real owner would answer were left open.
