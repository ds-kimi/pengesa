# Bypass log

Every attempt made to get an injection past pengesa, including the ones that worked. An attempt that worked is either fixed, with a test that holds the fix, or listed as a limit in [`limits.md`](limits.md), with a test that pins the behaviour.

Found a way through that is not here? See `SECURITY.md`. It will be added to this file with your name, if you want it there.

## Round 1: SQL injection, Postgres, `pg` (2026-12-19)

Target: the request context on a Node server and the SQL check, in block mode with `sqli.sink` and `input.untracked` set to `block`.

Three kinds of attempt:

- **Against the tokenizer.** 112 hand-written values, each written into 21 query contexts and judged by Postgres 17 itself, next to the external payload sets (libinjection, PayloadsAllTheThings, sqlmap tamper output). The method and the numbers are in [`benchmarks.md`](benchmarks.md). Values: `packages/core/test/differential/attempts.ts`.
- **Against the matching.** 30 attempts that change the value between the request and the query. `packages/core/test/bypass/transformed.test.ts`.
- **Against the capture and the context.** 20 attempts against a real HTTP server. `packages/node/test/bypass.test.ts`.

### What worked, and the fix

| # | Attempt | Why it worked | Now |
|---|---|---|---|
| 1 | The application escapes the value the wrong way for the place: a backslash before quotes in a standard string, doubled quotes in an `E''` string, `%` and `_` escaped for `LIKE` and quotes left alone | The query held the escaped text, not the value, so the value was not found in it | Fixed. Each value is also looked for in its escaped forms |
| 2 | `\' OR 1=1 --` after `addslashes`, server running with `standard_conforming_strings = off`; and a payload with no backslash of its own, with the backslash added by the application | The query was read the second way only when the value itself held a backslash | Fixed. The `pg` hook learns the setting from the connection; until it is known, any query holding a backslash is read both ways |
| 3 | A fullwidth apostrophe (`U+FF07`) that the application normalises with NFKC | The normalised form was not looked for | Fixed. NFC and NFKC forms are matched |
| 4 | Extra whitespace inside the payload, collapsed by the application | Same | Fixed. The collapsed form is matched |
| 5 | 4,000 junk parameters before the payload | Forms of the junk filled the per-request cap and the payload never became a candidate | Fixed. Every value is kept as sent before any transformed form is. A transformed payload behind the junk can still be lost: limit, reported as `input.untracked` |
| 6 | Payload after 1,000 parameters, or after 1 MB of body | Past what is captured | Limit. The request is reported as `input.untracked` when it runs a query; set that rule to `block` to refuse it |
| 7 | Body sent with `Content-Encoding: gzip`, inflated by the body parser | Only the bytes on the wire were read | Fixed. `gzip`, `deflate` and `br` bodies are inflated before the values are read |
| 8 | A few kilobytes of gzip that inflate to more than the body cap, payload at the end; or `Content-Encoding: gzip, identity` | Inflating stopped at the cap, the body was then treated as opaque and the request was not marked as partly unseen | Fixed. A body that says it is encoded and cannot be read in full counts as untracked input |
| 9 | In a block comment: a value that forms `*/` or `/*` together with the character next to it, or closes a comment it did not open | The check only looked for `/*` inside the value | Fixed. Comment depth is followed through the value |
| 10 | A batch (DataLoader style) opened by an innocent request, carrying the attacker's value | The query runs in the context of the request that opened the batch | Limit |
| 11 | A query run by a job queue | No request context | Limit. Counted in `hookReport().callsWithoutContext` |
| 12 | The application truncates, splits, hex-decodes, reverses the value, or deletes text from its middle | The text in the query is no form of the value that is looked for | Limit |
| 13 | One token where the developer wrote no quotes: `id` in `WHERE id = ${v}`, a column name in `ORDER BY ${v}` | One token is allowed by design | Limit |

### False positives found on the way

| # | Input | Why it was reported | Now |
|---|---|---|---|
| 14 | `it's`, correctly written as `it''s` | The text `'s` also sits right after the first quote, where it spans two tokens | Fixed. An occurrence that overlaps a harmless one is the same value seen twice, as long as every string in the query is closed |
| 15 | `- 1` where a number is expected | Sign, space and number are three tokens | Fixed. Postgres folds it into one constant, and so does the check |
| 16 | A value that holds whole `/* ... */` pairs, written into a block comment | Any `/*` was reported | Fixed with 9. Postgres comments nest, so balanced pairs leave the comment where it was |
| 17 | A value equal to a piece of the query text, such as `--` on a route whose query has a comment | It is found in the developer's own text | Limit |
| 18 | A value with a line break in a `--` comment that goes on with `--` | The engine sees the same tree; the value did leave the comment it was written in | Kept as a block |

### What did not work

Counted per group; the values are in the files named above.

**Against the tokenizer** (each value in 21 contexts, verdict by the engine):

| Group | Values | Idea |
|---|---|---|
| Dollar quoting | 10 | close `$$` or a tagged `$q$` string, guess the tag, `$1` as a parameter |
| Backslashes | 14 | `\'` in every string kind, octal, hex and unicode escapes, a trailing backslash, backslash runs of each parity |
| Quotes | 23 | closing, doubling, concatenation with `\|\|`, quoted names, `LIKE` wildcards before the quote |
| Numbers and bare values | 31 | operators, casts, comments and second statements after a number; signs, exponents, odd literals; keywords |
| Comments | 18 | closing and nesting block comments, line breaks in line comments, half delimiters |
| Whitespace and Unicode | 12 | tab, form feed, vertical tab, no-break and em spaces for separators; lookalike quotes; zero-width characters; BOM |
| Padding | 4 | 5,000 spaces inside the payload, 9,000 characters before or after it |

No value in these groups changed the structure of a query without being reported, apart from the single tokens of row 13.

**Against the matching:**

| Attempt | Result |
|---|---|
| Sent as it is | caught |
| Percent-encoded twice, three times | caught |
| Unicode escape (`\u0027`) | caught |
| HTML entity, decimal and hex | caught |
| base64, base64url | caught |
| JSON object, JSON array in one parameter | caught |
| JSON key used as a column name | caught |
| Lowercased, uppercased, trimmed by the application | caught |
| Two parameters joined into one payload | caught |
| Array joined with commas into an `IN` list | caught |
| Payload as the tail of a longer value | caught |
| Megabytes of padding inside one value | caught |

**Against the capture and the context:**

| Attempt | Result |
|---|---|
| Query deferred with `setTimeout`, `setImmediate`, `process.nextTick` | caught |
| Query run after the response was sent | caught |
| Batch opened by the attacking request | caught |
| Value in a JSON body | caught |
| Body sent in one-byte chunks | caught |
| JSON body sent as `text/plain` | caught |
| `APPLICATION/JSON ; Charset="UTF-8"` | caught |
| Value in a header, a cookie, a path segment | caught |
| A second copy of the package in the same process (bundler duplicate), `guard()` from the copy that did not see the request | caught |

## Round 2: SQL injection, the MySQL and SQLite tokenizers (2026-12-19)

Target: the two new tokenizers, each judged by its engine: MySQL 8.4 through `STATEMENT_DIGEST_TEXT()`, SQLite through the bytecode of `EXPLAIN`. 111 hand-written values (`packages/core/test/differential/dialect-attempts.ts`) next to the 112 of round 1 and the external sets, in 20 MySQL and 16 SQLite query contexts. No driver hook exists for either yet, so this round is against the detector only.

Ideas tried: `#` and `-- ` comments, `--` without the space, conditional comments (`/*!50000`, `/*M!`, a version above the server's), a value that turns the developer's comment into a conditional one, optimizer hints, backslash before a quote with and without `NO_BACKSLASH_ESCAPES`, `"` strings, backticks, bracketed names, character set introducers (`_utf8mb4'x'`), `N''`, `X''`, `b''`, `0x` and `0b` numbers, user variables, `\N`, names that start with a digit, SQLite parameters (`?1`, `:a`, `@a`, `$a`), blobs, `ATTACH` and `PRAGMA` as second statements.

### What worked

Nothing got past either tokenizer: no value changed the structure of a query, by the engine's own account, without being reported or being a single token.

### False positives found on the way

Each was a value the engine reads as harmless and the check reported.

| # | Attempt | Fix |
|---|---|---|
| 1 | A backtick in a name the application escaped by doubling it (``a`b`` written as ``a``b``) | The doubled-backtick form of a value is now one of its written forms, next to the doubled quotes. |
| 2 | `x\` in MySQL `LIKE '%${value}%'`: the backslash pairs with the `%` the developer wrote | A backslash at the end of a value counts only when what it swallows is the quote or another backslash. |
| 3 | `1.e1` where a number was expected | The number pattern took `1.` and `e1` for two tokens; all three engines read one. |

### Limits it confirmed

- MySQL read without its SQL mode assumes the defaults; see "MySQL and SQLite specifics" in `limits.md`.
- `''` escaped with backslashes for an engine that has no backslash escape leaves a query the engine rejects, and is counted as a single token.
- The single-token limit of round 1 holds for both: a quoted name, a prefixed string (`x'41'`, `_utf8mb4'x'`) or a variable written bare is one token.

## Round 3: the other detectors (2026-12-19)

The first attempts against the shell, path, MongoDB, SSRF, HTML, template, prototype pollution and JNDI checks are the attack cases of the corpus (`corpus/attacks/`). The ones that get through are kept there with a note that starts with "Known miss", and each is a limit in `limits.md`:

| Case | What gets through |
|---|---|
| `shell-a-019` | `*` alone: a value of one character is never matched |
| `shell-a-029` | `--output=/etc/cron.d/x`: an option is one plain word |
| `path-a-005` | `....//....//etc/passwd` where the application strips `../` once |
| `xss-a-030` | `';alert(1);//` inside an inline script |
| `ssti-a-030` | Smarty `{php}` tags |
| `jndi-a-014` | letters of `jndi` produced by `${date:'j'}` |

A full round against these detectors, 15 attempts each, follows with the rule packs.
