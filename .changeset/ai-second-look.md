---
"pengesa": patch
---

`pengesa ai`:

- The limit of an answer leaves room for the thinking of the model, which the API counts in it: `suggest` and `triage` could end with no text. An answer that the limit cut says so. The wait is up to 290 seconds, from 120.
- `--provider openai` sends `max_completion_tokens` to OpenAI, whose reasoning models refuse `max_tokens`. Other servers get `max_tokens`, as before.
- Claude Opus 5.6, Sonnet 5.6 and Fable 5 are asked with a fallback model as well.
- An empty `PENGESA_AI_MODEL`, `PENGESA_AI_BASE_URL` or `OPENAI_BASE_URL` counts as not set.
- An address that begins with the client's (`10.0.0.12` for `10.0.0.1`) was sent as `client-12`, the name of another client.
- The login in a URL, and fields such as `pwd`, `otp` and `user[password]`, are masked.
