---
'pengesa': patch
---

Security, every sink rule: a payload is found inside base64 of JSON (a cursor), in `btoa(encodeURIComponent(text))`, in base64 with characters that `Buffer.from` skips, and in a JSON parameter over 8 kB.

Security, `shell.sink`: two values that only act together (`;` and `reboot`), a backtick in single quotes inside backticks, and the command line of `bash -ceu`, `sh -c --`, `bash.exe`, `su -c` and `ssh host command`.

Security, `ssrf.sink`: a value that ends a host the application began (`http://example.com` + `.evil.test`), and an `http:` URL that the application turns into `https:`.
