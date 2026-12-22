# The judge

Optional, and off unless you import it. A language model reads what the rules
and your detectors reported **and let through**, one client at a time, and
says whether it adds up to an attack. Ten small oddities can be one attack
that no single rule is sure of.

```ts
import { judge } from 'pengesa/judge';

app.use(
  pengesa(
    { mode: 'block', rules: { 'judge.hold': 'block' } },
    { detectors, reviewer: judge() }, // or install, or any adapter on Node
  ),
);
```

Without `rules: { 'judge.hold': 'block' }` a verdict is only reported, once
per client, as an event with the rule `judge.hold`. Start there.

## What happens

1. A rule or a detector reports a request and does not block it. A request
   nobody reported never reaches the judge: no call, no delay, no cost.
2. After three reported requests from one client within five minutes, the
   model is asked about them, in the background. The request is not delayed.
3. It answers `attack`, `normal` or `unsure`. Any other answer is dropped.
4. On `attack` the client is refused for ten minutes, in this instance only.
   On anything else nothing happens, and the client is read again when it has
   twice as many reports.

No answer, a slow one, an error or an empty budget: nobody is held, and one
line in the log says so.

## Options

| Option | Default | What it does |
|---|---|---|
| `provider`, `model`, `baseUrl` | from the environment, as for [`pengesa ai`](ai.md#providers) | The model asked. With `anthropic` and no model named: `claude-haiku-5-5`. `ollama` keeps everything on your machine |
| `ask` | | Your own function from a prompt to the model's text, instead of a provider |
| `minReports` | `3` | Reported requests from one client before the model is asked |
| `window` | `'5m'` | How far back they are read together |
| `hold` | `'10m'` | How long the client is refused |
| `timeout` | `'20s'` | Longest wait for an answer |
| `budget` | `{ perMinute: 10, perDay: 500 }` | Calls to the model, per instance. Past it the judge does nothing and says so |
| `wait` | off | `{ routes: ['GET /export'], timeoutMs: 2000 }`: see below |

A missing key or a bad option stops the app at start-up.

## Waiting for the verdict

On the routes in `wait`, a request that was just reported and not blocked
waits for the verdict before your handler runs, up to `timeoutMs`, then goes
through. It only applies when `judge.hold` blocks. A request with a body is
checked by detectors once the body has arrived, when your handler is already
running, so it does not wait for those.

## What to know before turning it on

- **A client can write to the model.** What it sends is in the events. They
  are passed as data, and the prompt holds one client only, so the worst it
  can reach is a wrong verdict about itself. Nothing the model writes gets
  into your logs: only the verdict is kept.
- **A client is an address** (a /64 for IPv6). People behind one office or
  mobile network are held together, as with a rate limit. Someone who gets a
  visitor's browser to send odd requests to your site can get that visitor
  held for a while.
- **Events leave your machine**, unless the model is local. They are redacted
  as for [`pengesa ai`](ai.md#what-is-sent): no address, secrets and emails
  masked.
- **It runs on Node only**, where pengesa sees the HTTP server, and its memory
  is per instance.
- To never hold a client: `allow: [{ ip: '198.51.100.0/24', rules: ['judge.hold'] }]`.
