# AI tooling

Optional. A language model can help read events: explain one, sort a batch
into attacks and false positives, suggest a config change, write a summary.
It runs when you run it, from the command line, never from the app. The one
exception is a separate entry you have to import yourself: [the judge](judge.md).

```sh
npx pengesa ai explain            # the newest event, in plain words
npx pengesa ai triage --since 24h # attack or false positive, for each flagged event
npx pengesa ai suggest --event 3  # a verdict and a config change to apply by hand
npx pengesa ai report             # a short written summary of the period
```

## What it can and cannot do

- **None of these commands can allow or block a request.** Nothing in the
  request path imports the AI code; a test fails the build if anything does.
- **It never edits a file.** `suggest` prints a change; writing it is your
  step. The change is built by pengesa from the event (a narrow allow
  entry, `'block'` for a rule that only reported, or block mode); the model
  only gives the verdict.
- **Answers are parsed into a fixed shape** and anything else is dropped.
  Free text is printed with control characters removed. Events are attack
  payloads, and a payload can try to talk to the model.

## Providers

| `--provider` | Needs | Model |
|---|---|---|
| `anthropic` | `ANTHROPIC_API_KEY` | default `claude-opus-5-5` |
| `openai` | `OPENAI_API_KEY` | `--model` required |
| `ollama` | a local Ollama | `--model` required |

Any server that speaks the OpenAI chat completions API works with
`--provider openai --base-url <url>`. Defaults can come from
`PENGESA_AI_PROVIDER`, `PENGESA_AI_MODEL` and `PENGESA_AI_BASE_URL`.

With Ollama or another local server, nothing leaves your machine.

## What is sent

Events are redacted again before they leave: token shapes, credentials in
query strings, emails and long secrets are masked, and client addresses
are replaced by `client-1`, `client-2`... so the model can still tell
repeat clients apart.

See the exact request first, with keys masked and no key needed:

```sh
npx pengesa ai triage --dry-run
```
