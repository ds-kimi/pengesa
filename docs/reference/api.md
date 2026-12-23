# API

Every name the package exports, by entry point. The types in your editor say the same
with more words. Options that several entries share are in
[configuration](../guides/configuration.md).

| Import | For |
|---|---|
| [`pengesa`](#pengesa) | detectors, their cases, event sinks. Runs anywhere |
| [`pengesa/next`](#pengesanext) | Next.js |
| [`pengesa/express`](#pengesaexpress), [`/fastify`](#pengesafastify), [`/koa`](#pengesakoa), [`/hono`](#pengesahono) | those frameworks |
| [`pengesa/fetch`](#pengesafetch) | any server that takes a `Request` and gives a `Response` |
| [`pengesa/node`](#pengesanode) | any Node process; jobs; the file sink |
| [`pengesa/stores`](#pengesastores) | shared rate-limit counters |
| [`pengesa/ai`](#pengesaai) | what `pengesa ai` is made of |

**What throws.** A bad config, detector or option throws an error with
`code: 'PENGESA_CONFIG'` at start-up, never during a request. A blocked call throws
`PENGESA_BLOCKED`. Everything else inside pengesa fails open and goes to `onError`. Tell
errors apart by `code`, not by class.

| `code` | Where you meet it |
|---|---|
| `PENGESA_CONFIG` | thrown at start-up |
| `PENGESA_BLOCKED` | thrown by the call that was stopped, by `setUser`, by a guarded action |
| `PENGESA_INVALID_INPUT` | thrown by a guarded action whose schema refused; `issues` says why |
| `PENGESA_UNAUTHORIZED` | thrown by a guarded action whose `auth` refused |
| `PENGESA_STORE`, `PENGESA_SINK` | given to `onError`: a store or a sink failed, the request went on |

## In every adapter

These are exported by `pengesa/node`, `/next`, `/express`, `/fastify`, `/koa` and
`/hono` with the same meaning. On Edge, `pengesa/next` has `guard`, `guardJob`, `guardTool` and
`untrusted`, and `pengesa/hono` has `guard`: they return what they are given and check
nothing.

| Name | |
|---|---|
| `setUser(user)` | Names the user of the request, `{ id }`. Await it. Throws `PENGESA_BLOCKED` for a user in `deny.users` when `user.deny` blocks. Outside a request it does nothing. [Guide](../guides/configuration.md#naming-the-user) |
| `setTenant(id)` | Names the tenant of the request, for `tenant.sink` and detectors. [Guide](../guides/configuration.md#tenant-isolation) |
| `withoutTenant(fn)` | Runs `fn` without the tenant check, and returns what it returns. Await a lazy query inside it |
| `guard(db)` | Protects a database client the hooks cannot reach. Returns the same object. Never throws. [Guide](../guides/monitor-to-block.md#1-check-the-hooks-fired) |
| `guardJob(name, handler)` | Gives work without a request a context, so that calls in it are checked. Returns a function with the same signature |
| `guardTool(name, handler)` | `guardJob` for a tool that a model calls, with its first argument checked. Returns a function with the same signature. [Guide](../guides/tools.md) |
| `untrusted(value)` | Marks stored data as client input for this request or job. Returns `value`. The last 1,000 texts are kept |
| `isBlockedError(error)` | True for a block of any copy of pengesa, also when it is the `cause` of a failed `fetch` |
| `hookReport()` | Which hooks saw a call, and how many calls had no request. What `doctor` prints |
| `part`, `engineVersion` | Name and version of this part. For `doctor` and bug reports |

`isBlockedError`, `part` and `engineVersion` are in the Edge builds too.

| Type | |
|---|---|
| `PengesaConfig` | the first argument: [the config](../guides/configuration.md#the-config) |
| `InstallOptions` | the second, on Node: [install options](../guides/configuration.md#install-options) |
| `BlockResponder` | the `blockResponse` option: takes a `BlockedRequest`, returns a `BlockedResponse`, or `undefined` for the default answer. Must not throw or wait |
| `BlockedRequest`, `BlockedResponse` | what it is given (`path`, `headers`, `ruleId`, `retry`, `status`, `responseHeaders`) and gives back (`status`, `contentType`, `body`, `headers`) |

## `pengesa`

### Detectors

[Guide](../guides/detectors.md). Each returns a detector for the `detectors` option.
All take `id`, `routes` and `why`. The builders throw `PENGESA_CONFIG` for a bad option.

| Name | |
|---|---|
| `defineDetector(detector)` | One written by you: `id`, `on`, `check`, `why`, and `routes`, `jobs`. Returns it; problems are found at start-up |
| `onlyQueries({ shapes, jobs })` | These routes run these SQL queries and no other. Not MongoDB |
| `ownedBy({ table, column })` | Every SQL query on the table is limited to the user of `setUser`. Not MongoDB |
| `onlyHosts({ hosts })` | These routes connect to these hosts |
| `onlyFiles({ read, write })` | These routes use these files and folders, by absolute path |
| `neverFromClient({ fields })` | The client never sends these fields. `routes` is required |
| `sequence({ key, limit, window, count, across })` | Ids tried in turn, or a code used again. `count` is `'different'` (default) or `'same'`; `across` is `'client'` (default) or `'everyone'`. `routes` is required |
| `trap({ paths, fields })` | Names that exist nowhere in the app. No `routes`. A path is reported, never blocked |
| `defineCases(detector, { attacks, normal })` | The cases that prove one. [Guide](../guides/forge.md#cases) |
| `queryShape(sql, dialect, options)` | The query with its data taken out; `undefined` when it cannot be read. `dialect` is `'postgres'` when left out |

| Type | |
|---|---|
| `Detector`, `DetectorKind` | a detector, and what it is `on` |
| `DetectorInput`, `DetectorMatch` | what `check` takes (`call`, `request`, `user`, `tenant`, `memory`) and returns (`reason`, `value`, `unsure`) |
| `DetectorRequest`, `DetectorMemory` | the `request` and the `memory` it is given |
| `DetectorCases`, `CaseLists`, `DetectorCase`, `CaseStep`, `CaseRequest` | a cases file, its two lists, one case, one step, the request of a step |
| `BuilderOptions` | `id`, `routes`, `why` |
| `OnlyQueriesOptions`, `OwnedByOptions`, `OnlyHostsOptions`, `OnlyFilesOptions`, `NeverFromClientOptions`, `SequenceOptions`, `TrapOptions` | the options of each builder |
| `SequenceKey` | `'params.id'`, `'body.order.coupon'`, or a function of the request |
| `SqlDialect` | `'postgres'`, `'mysql'` or `'sqlite'` |

### Event sinks

For the `sinks` option. [Guide](../guides/events-and-dashboard.md#where-events-go). All
but `stdoutSink` send in the background and take the `BatchOptions`: `maxBatch` (50),
`flushMs` (1000), `maxQueue` (1000), `onError` (`console.error`).

| Name | |
|---|---|
| `stdoutSink(write)` | One JSON line per event. The default sink. `write` replaces `console.log` |
| `webhookSink({ url, secret, format, headers, timeoutMs, name, fetch })` | POSTs batches. `timeoutMs` is 5000. Throws `PENGESA_CONFIG` for a URL that is not http or https |
| `slackSink(url, options)`, `discordSink(url, options)` | The same, as a short message. The URL comes first |
| `otlpSink({ url, headers, resource })` | OpenTelemetry log records. Throws like `webhookSink` |
| `batchSink(name, send, options)` | Makes a background sink out of your own `send(events)` |

| Type | |
|---|---|
| `EventSink` | `name` and `write(event)`: what a sink of your own needs |
| `BatchedSink` | one that also has `flush()` and `dropped`. On a serverless host, call `flush()` before the instance stops |
| `SecurityEvent` | [an event](../guides/events-and-dashboard.md) |
| `BatchOptions`, `WebhookSinkOptions`, `OtlpSinkOptions` | the options above |

### Other

| Name | |
|---|---|
| `VERSION` | the version of the engine |
| `STATE_KEY` | the symbol under which copies of pengesa in one process share their state. Read by `doctor` and by tests; not for applications |

## `pengesa/next`

[Guide](../guides/next.md). Also [what every adapter has](#in-every-adapter).

| Name | |
|---|---|
| `register(config, options)` | Installs pengesa. Call it in `register()` of `instrumentation.ts`. Does nothing on Edge. Throws only for a bad config |
| `guardAction(schema, action, options)`, `guardAction(action, options)` | Wraps a server action: origin, rate limit, `auth`, schema. Throws what it refuses, or returns what `onRefused` gives |
| `guardRoute(handler, options)` | The same for a route handler, which gets the parsed input as third argument. Answers 403, 401, 400 or 429 |
| `withPengesa(handler, config, options)` | The request layer in `proxy.ts` or `middleware.ts`, then your handler if you give one |

| Type | |
|---|---|
| `GuardAction`, `ActionOptions` | `guardAction` and its options: `auth`, `rateLimit`, `allowedOrigins`, `onRefused` |
| `GuardRoute`, `RouteOptions` | `guardRoute` and its options: `schema`, `auth`, `rateLimit`, `allowedOrigins` |
| `GuardRateLimit` | `limit`, `window`, `id`, `store`, `count` |
| `Refusal` | what `onRefused` is given: `code`, `ruleId`, `retry`, `issues` |
| `StandardSchema` | the part of [Standard Schema](https://standardschema.dev) that is used |
| `WithPengesa`, `ProxyHandler`, `ProxyOptions` | `withPengesa`, your handler, and its options: `rules`, `detectors`, `store`, `sinks`, `versions`, `clientIp`, `blockResponse`, `onError` |

## `pengesa/express`

[Guide](../guides/express.md). Also [what every adapter has](#in-every-adapter).

| Name | |
|---|---|
| `pengesa(config, options)` | Installs pengesa and returns the middleware to mount first. An installation that is already there is kept. Throws only for a bad config |
| `pengesaErrors()` | The error middleware to mount last, so that a block is not taken for a crash |
| `Middleware`, `ErrorMiddleware`, `Next` | types of the two and of `next` |

## `pengesa/fastify`

[Guide](../guides/fastify.md). Also [what every adapter has](#in-every-adapter).

| Name | |
|---|---|
| `pengesa(config, options)` | Installs pengesa and returns the plugin to register before your routes |
| `PengesaPlugin` | its type |

## `pengesa/koa`

[Guide](../guides/koa.md). Also [what every adapter has](#in-every-adapter).

| Name | |
|---|---|
| `pengesa(config, options)` | Installs pengesa and returns the middleware to mount first |
| `Middleware`, `KoaContext`, `Next` | its type, and those of its arguments |

## `pengesa/hono`

[Guide](../guides/hono.md). One import, two builds: on Node also
[what every adapter has](#in-every-adapter); on Bun, Deno and Workers the names below,
`guard`, `isBlockedError`, `part` and `engineVersion`.

| Name | |
|---|---|
| `pengesa(config, options)` | The middleware to mount first. On Node it also installs the hooks |
| `pengesaErrors(fallback, { blockResponse })` | For `app.onError`: answers a block with a 403 and gives every other error to `fallback` |
| `safeFetch(c, fetcher)` | A `fetch` that refuses a non-public host named by a value of the request. On Node the connection is checked already |
| `HonoOptions`, `HonoNodeOptions` | options of the middleware, and those with the install options. `clientIp(c)` says where the client is |
| `HonoContext`, `Middleware`, `Next`, `ErrorHandler`, `ClientAddress`, `Fetch` | types of the above |

## `pengesa/fetch`

[Guide](../guides/fetch.md).

| Name | |
|---|---|
| `pengesa(config, options)` | Builds a `Guard`, once at start-up. Throws `PENGESA_CONFIG` there. `options`: `rules`, `detectors`, `store`, `sinks`, `blockResponse`, `onError` |
| `isBlockedError`, `PengesaConfig`, `BlockResponder`, `BlockedRequest`, `BlockedResponse` | as [in every adapter](#in-every-adapter) |
| `VERSION`, `STATE_KEY` | as [in `pengesa`](#other) |

| Type | |
|---|---|
| `Guard` | `check(request, address)`: the `Response` to send, or nothing. `inspect(request, address)`: the `Decision`. `fetch(request, fetcher)`: a `fetch` that refuses a non-public host the request named. `read(request)`: what was read, for an adapter. `config`. None of them throws because of a request |
| `Decision` | `action` (`allow`, `flag`, `block`), `findings`, `blockedBy`, `ip` |
| `FetchOptions` | the options |
| `ClientAddress` | an address the platform vouches for, or `{ platformIp, socketIp }` |
| `Fetch` | the shape of `fetch` |

## `pengesa/node`

Also [what every adapter has](#in-every-adapter).

| Name | |
|---|---|
| `install(config, options)` | Hooks the servers and the dangerous calls of this process. Call it once, before the app loads. A second call returns the first installation. Runs [no request rule](../guides/express.md#or-with-a-preload-file) unless `rules` gives some. Throws only for a bad config |
| `startupLine(runtime)` | the line `install` prints |
| `describeHook(record)` | the state of one hook in the words of `doctor` |
| `fileSink({ path, maxBytes, keep })` | Appends events to `.pengesa/events.jsonl`, 10 MiB a file, 5 kept, readable by its owner only |
| `DEFAULT_EVENTS_FILE` | that path |
| `currentContext()`, `runWithContext(context, fn)` | the request being served, and a function run inside it. For adapters |

| Type | |
|---|---|
| `Runtime` | what `install` returns: `engine`, `config`, `sinks`, `detectors` and more |
| `RequestContext` | what is known about a request. For adapters; its fields can change |
| `HookReport` | `hooks` and `callsWithoutContext` |
| `PengesaUser` | `{ id }` |
| `FileSinkOptions` | the options of `fileSink`, with the `BatchOptions` |

## `pengesa/stores`

[Guide](../guides/rate-limit-stores.md). For the `store` option. When a store fails, the
request is allowed and the error reported. Every key starts with `prefix`, by default
`pengesa:rl:`.

| Name | |
|---|---|
| `new MemoryStore({ maxKeys })` | The default: in this process. 50,000 keys, the least used go first |
| `new RedisStore(client, { prefix })` | Exact, over a connected ioredis or node-redis client, which stays yours to close |
| `new UpstashStore({ url, token, prefix, fetch })` | Exact, over HTTP: one request per hit |
| `new KvStore(namespace, { prefix })` | Workers KV. Best effort: hits at the same moment can count as one |

| Type | |
|---|---|
| `RateLimitStore`, `WindowCounts` | [what a store of your own implements](../guides/rate-limit-stores.md#your-own), and what it returns |
| `MemoryStoreOptions`, `RedisStoreOptions`, `UpstashStoreOptions`, `KvStoreOptions` | the options above |
| `RedisClient`, `IoRedisLike`, `NodeRedisLike`, `KvNamespaceLike`, `UpstashFetch` | the parts of a client that are used |

## `pengesa/ai`

What [`pengesa ai`](../guides/ai.md) is made of, for a script of your own. No other
entry imports it.

| Name | |
|---|---|
| `resolveProvider({ provider, model, baseUrl }, env)` | The provider that was chosen, from the arguments, then from `env`. Throws when none is named and no key is set |
| `anthropicProvider(options)`, `openAiProvider(options)` | One provider. The second fits any server with that API |
| `ANTHROPIC_DEFAULT_MODEL`, `OLLAMA_URL` | the defaults |
| `redactForAi(events)` | The events as they may leave the machine. Call it before any prompt |
| `scrub(text, nameOf)` | A text with secrets and emails replaced |
| `explainPrompt(event)`, `triagePrompt(events)`, `suggestPrompt(event)`, `reportPrompt(events, period)` | The prompt of each task, from redacted events |
| `REPORT_SAMPLE` | how many events `reportPrompt` sends at most: 100 |
| `send(provider, prompt, fetch)` | Sends it and returns the text of the model. Throws with the provider and the status |
| `describeRequest(request)` | What would be sent, with the keys masked |
| `parseTriage(text, count)` | The answer as `TriageItem`s. What has the wrong shape is dropped |
| `parseSuggestion(text, event)` | The answer as a `Suggestion`. Throws when it has no valid verdict |
| `part`, `engineVersion` | as [in every adapter](#in-every-adapter) |

Types: `Provider`, `ProviderChoice`, `Prompt`, `HttpRequest`, `AiFetch`, `AiEvent`,
`TriageItem`, `Suggestion`, `Verdict`, `Env`.
