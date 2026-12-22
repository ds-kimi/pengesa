---
"pengesa": patch
---

The checks on commands, files, outbound requests and compiled code catch more ways around them: `http:127.0.0.1` and `http:///127.0.0.1`, hosts with invisible characters, `/etc//passwd` given to `path.resolve`, a climb followed by an extension the app adds, an absolute path in a route parameter, a payload padded with thousands of spaces or repeated many times, and options hidden behind `sh -c` in a list of file names. A value that was quoted or escaped correctly for the shell (`\$5`) is no longer reported.
