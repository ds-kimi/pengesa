---
"pengesa": patch
---

`sqli.sink` finds two values that turn the clause between them into text (`x'` and `'7`) also when that clause sets another column first, follows a cast, or ends in a typed literal or `||`. `UPDATE notes SET body='${body}', seen=1 WHERE id='${id}'` wrote every row.
