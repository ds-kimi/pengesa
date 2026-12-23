# AI tooling

Optional. A language model can help read events: explain one, sort a batch
into attacks and false positives, suggest a config change, write a summary.
It runs when you run it, from the command line, never from the app.

```sh
npx pengesa ai explain            # the newest event, in plain words
npx pengesa ai triage --since 24h # attack or false positive, for each flagged event
npx pengesa ai suggest --event 3  # a verdict and a config change to apply by hand
npx pengesa ai report             # a short written summary of the period
```

## What it can and cannot do

- **No model call can allow or block a request.** Nothing in the request
  path imports the AI code; a test fails the build if anything does.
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

OpenAI itself is sent `max_completion_tokens`, every other server
`max_tokens`: a gateway in front of a model that refuses the second does not
work.

With Ollama or another local server, nothing leaves your machine.

## What is sent

Events are redacted again before they leave: token shapes, credentials in
query strings and URLs, and long secrets are masked. Client addresses and emails are
replaced by `client-1`, `client-2`... and `[email-1]`, `[email-2]`... so the
model can still tell repeat clients and accounts apart. A redirect is not followed.
The path of the request and the line of your code that made the call (`lib/search.ts:14`) are sent.

See the exact request first, with keys masked and no key needed:

```sh
npx pengesa ai triage --dry-run
```
