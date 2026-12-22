# Roadmap

What pengesa v1 leaves out, and why. A small, correct v1 beats a wide one
([design, D17](design.md)). Nothing here is promised; each item says what
would have to be true for it to come in.

## Not in v1, on purpose

| Left out | Why | Use instead |
|---|---|---|
| Security headers and CSP | helmet, Next's `headers()` and every framework already do this well. A second place to set them is a second place to get them wrong. | helmet, `next.config` headers |
| Bot fingerprinting and CAPTCHA | Needs a reputation network or a challenge service, which means an account or an outside call. `deny.userAgents` is not this: it is a list the user opts into, matched on a header any client can change, like `deny.ips`. | A bot service at the edge, if you need one |
| Email validation | Not an attack the app's process can see better than the form library can. | Your schema library |
| IP reputation feeds | A feed is an outside service, and a stale one blocks real users. `deny.ips` takes a list you manage. | A feed in your proxy or CDN |
| A hosted dashboard | No account and no external service is the point. The local dashboard and the sinks cover the need. | `pengesa dashboard`, `webhookSink` to your own log store |
| Auto-blocking repeat offenders across instances (`waves.block` stays per instance, in memory) | A shared ban list is a shared state that an attacker can poison with a forged address, and one bad entry blocks real users on every instance. | Rate limits on a shared store |

## Done elsewhere, not here

From [research](research.md#is-the-gap-real):

- **IDOR with no set-up.** `tenant` checks that a query is scoped to the
  current tenant, and a [detector](guides/forge.md) of the app can check the
  rest. Finding out alone who may read which row needs a model only the app has.
- **Bot reputation and email checks** (Arcjet). Need a hosted service.
- **Fix pull requests** (Patchborn). Out of a runtime library's job.

## Tried, and dropped

- **A language model that judges what the rules only report.** It held 5 of 100
  ordinary visitors, against a limit of 1 set before it was written
  ([measurements](benchmarks.md#would-a-language-model-catch-what-the-rules-only-report)).

## Candidates for later

Each needs evidence before it ships, the same as the v1 detectors
([D18](design.md)):

- **Promoting rules to `stable`.** Every detection rule is `preview` in v1.
  A rule is promoted once it has run against the corpus and real traffic
  with no false positive that a release could not fix first.
- **More SQL drivers** (Prisma's query engine, Drizzle's own drivers on
  Edge), once each can be held to a
  differential test.
- **Upload contents.** Parsing CSV and spreadsheet uploads into values
  (bypass `prod-x-042`).
- **Worker threads** (bypass `prod-x-016`): carrying the request context
  into a worker.
- **Verified deployments** on Vercel, Netlify and Fastly, which v1 has
  built for but never run.
