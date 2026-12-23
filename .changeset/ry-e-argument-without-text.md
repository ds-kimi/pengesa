---
"pengesa": patch
---

`spawn` threw a `TypeError` when an argument was an object that cannot be written as text, such as one made with `Object.create(null)`, in a call that Node itself runs. The call now goes through, and the arguments beside it are checked.
