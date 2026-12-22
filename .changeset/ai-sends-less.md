---
"pengesa": patch
---

`pengesa ai` sends less and shows it right:

- Emails written as `ana%40example.com`, or with letters outside ASCII, were sent as they are. So were the client's address inside a reason or a value, reset tokens of 32 hexadecimal digits, and short keys such as `AIza...` and `glpat-...`.
- A redirect from the model's address is refused: it would have taken your key and the events to another host.
- `--dry-run` with only `OPENAI_API_KEY` set showed a request to Anthropic. It now shows the provider a real run would use.
- `--limit 0`, or a limit that is no number, sent every flagged event. The limit is now 1 to 200.
- The model's reason is printed on one line, so it cannot pass for the change pengesa proposes.
