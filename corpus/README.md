# Corpus

Recorded requests, attacks and harmless ones, that the replay suite runs through pengesa. `pnpm test` runs it (`tests/corpus.test.ts`) and prints, per detector, how many attacks were found and how many harmless requests were reported, at the request layer and at the sink.

```
corpus/attacks/<detector>.json   requests that are attacks
corpus/bypass/<detector>.json    attacks written to get around the detector as it stood
corpus/benign/<detector>.json    requests that are not attacks, picked to look like they are
corpus/product/round-<n>.json   attempts against the whole product, each made by a test
```

The folder gives a case its label and the file name its detector. Each file is a JSON array with one case per line.

## A case

```json
{
  "id": "sqli-a-012",
  "source": "own",
  "note": "optional: what the case is about",
  "request": { "method": "GET", "url": "/search?q=%27%20OR%201%3D1%20%23" },
  "sink": { "kind": "sql", "dialect": "mysql", "argument": "SELECT * FROM accounts WHERE email = '' OR 1=1 #' AND active = 1" },
  "expect": { "request": "flag", "sink": "block" }
}
```

- **`id`** is permanent: `<detector>-a-<n>` for an attack, `<detector>-x-<n>` for a bypass attempt, `<detector>-b-<n>` for a benign case. New cases go at the end of the file.
- **`source`** says where the payload comes from: `own`, or the project and its licence. A payload is only attributed to a project when it is in it verbatim.
- **`request`** is what the client sends: `method`, `url` as received (encoded), and optionally `headers` and `body`.
- **`sink`** is the dangerous call the application would make while serving the request, with its argument written out in full, the way the application built it, escaping included. A benign case with a quote in the value shows the argument correctly escaped, or a parameterised query.

  | `kind` | `argument` |
  |---|---|
  | `sql` | the query text; `dialect` is `postgres`, `mysql` or `sqlite` |
  | `shell` | the command line given to a shell |
  | `path` | the path given to the file system |
  | `nosql` | the MongoDB filter, pipeline or update |
  | `prisma` | `{ "where": ..., "model": ..., "models": ... }`: the `where` of a Prisma call, the model it is on, and the type of each field; a filter that is reported and never blocked counts as `allow` |
  | `outbound` | `{ "host": ..., "address": ... }`: the host asked for and, when known, the address dialled |
  | `html` | the HTML response |
  | `template` | the template source given to the engine |
  | `log` | the text written to a log |
  | `assign` | the key path of a deep set or merge, as an array |

- **`expect`** is what pengesa does today. `request` is `flag` or `allow`: the request layer never blocks. `sink` is `block` when the sink check reports the call, which is a block once its rule blocks, else `allow`.

## Bypass attempts

`bypass/` is the record of the stress rounds: for each detector, at least fifteen attacks built from one idea each for getting past it (a second encoding, a Unicode look-alike, a value split over parameters...). The note names the idea. An attempt that was found stays as a regression test. One that still gets through has a note that starts with `Known miss`, says why, and ends with what was tried. `docs/bypass-log.md` tells the story of each round.

The detectors `cve`, `protocol` and `probe` have no sink: for them the request rule is all there is, and a miss is a case with `"request": "allow"`.

## Attempts against the product

`product/` holds the rounds that attack pengesa the way it is installed: a running server, its hooks, an adapter, and since round 6 a value that is stored and used later with no request (second-order injection), which no replayable case can express, since a case always has its request. Such an attempt is a request and what the application does with it, so it lives in a test, not in a replayable case. The file is the index: `id` (`prod-x-<n>`), `layer`, the `idea`, the `outcome` (`caught`, `fixed` after it got through, or `limit`) and the `test` file that makes the attempt under that id. `tests/hardening/catalogue.test.ts` reads every round file and fails when an entry has no test, or a limit is missing from `docs/bypass-log.md`.

## Misses stay in

An attack that pengesa does not find is recorded with `"sink": "allow"` and a note that starts with `Known miss`. It counts against the detection rate, and the day a change finds it, the test fails until the case is updated. The same goes for a harmless request that is flagged: it is recorded with `"request": "flag"` and counts as a false positive.

## Adding a case

Add it to the end of the right file with the outcome you expect, run `pnpm vitest run tests/corpus.test.ts`, and read the difference. A benign case that is reported at a sink is a bug in the detector, not something to record.
