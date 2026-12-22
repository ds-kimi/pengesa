# Guides

Start with the [quick start](../../README.md#quick-start), then:

- [Configuration](configuration.md): every option, with its default and why it is set that way, including `restrict`, `deny.users`, `deny.userAgents`, `waves`, `outbound` and `tenant`
- [From monitor to block](monitor-to-block.md): the steps to turn blocking on without breaking anything
- [Detectors of your own](detectors.md): rules about your application that no built-in rule can know, ready-made or written by you
- [Forge](forge.md): the ways into your app and the dangerous calls they may reach; proving your detectors; being asked about new routes
- Frameworks: [Next.js](next.md) · [Express and NestJS](express.md) · [Fastify](fastify.md) · [Hono](hono.md) · [Koa](koa.md) · [Fetch API servers (SvelteKit, React Router, Nuxt, Astro, Workers)](fetch.md)
- [Rate-limit stores](rate-limit-stores.md): memory, Redis, Upstash, Workers KV
- [Events, dashboard and report](events-and-dashboard.md): where events go (including OpenTelemetry), how to read them, and the routes inventory
- [AI tooling](ai.md): optional help to read events, never in the request path
- [The judge](judge.md): optional, a language model that reads what was reported and let through, and can have a client held

What pengesa does not do, and every known way around it, is in
[`../limits.md`](../limits.md). Read it before you rely on a layer.
