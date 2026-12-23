# Guides

Three ways in:

- **Protect my app in five minutes.** The [quick start](../../README.md#quick-start),
  then [from monitor to block](monitor-to-block.md).
- **Add protection made for my app.** [Forge](forge.md): follow it once on a small app,
  then take a [recipe](recipes.md).
- **I use a coding agent.** [Skills](skills.md): what to say to it, what it writes and
  what it costs.

## Set it up

- [Configuration](configuration.md): every option, with its default and why it is set that way, including `restrict`, `deny.users`, `deny.userAgents`, `waves`, `outbound` and `tenant`
- [From monitor to block](monitor-to-block.md): the steps to turn blocking on without breaking anything
- Frameworks: [Next.js](next.md) · [Express and NestJS](express.md) · [Fastify](fastify.md) · [Hono](hono.md) · [Koa](koa.md) · [Fetch API servers (SvelteKit, React Router, Nuxt, Astro, Workers)](fetch.md)
- [MCP servers and AI tools](tools.md): checking what a model sends to a tool, and keeping stdout for the protocol
- [Rate-limit stores](rate-limit-stores.md): memory, Redis, Upstash, Workers KV

## Rules of your own

- [Forge](forge.md): the ways into your app and the dangerous calls they may reach; proving your detectors; being asked about new routes
- [Recipes](recipes.md): ten complete detectors with their cases, to copy
- [Detectors](detectors.md): the ready-made ones, and how to write one
- [Skills for your coding agent](skills.md)

## Run it

- [Events, dashboard and report](events-and-dashboard.md): where events go (including OpenTelemetry), how to read them, and the routes inventory
- [Troubleshooting](troubleshooting.md): nothing is reported, a detector is `redundant` or `rejected`, a normal user was blocked
- [AI tooling](ai.md): optional help to read events, never in the request path

## Look it up

- [Command line](../reference/cli.md) · [API](../reference/api.md) · [Rules](../reference/rules.md)

What pengesa does not do, and every known way around it, is in
[`../limits.md`](../limits.md). Read it before you rely on a layer.
