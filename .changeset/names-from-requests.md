---
"pengesa": patch
---

`pengesa routes --shapes` listed a query with a name that came from the request when it was sent as `-name`, `name:desc` or in a list, in a header of the application, or with a quote in it. Such a query is now left out, as the others were.
