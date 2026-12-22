---
'pengesa': patch
---

Security: `sqli.sink` looked at the first 32 places of a value in a query. A value sent many times, so that it filled a list of harmless places first, got past it in the place after. It now looks at 50,000 more. The Postgres reading of `N'...'` follows `standard_conforming_strings` like a plain string, and a carriage return no longer ends a line comment for MySQL and SQLite, as in the engines themselves.
