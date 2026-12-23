---
"pengesa": patch
---

Security: `tenant.sink` finds the value of `$1` when the driver of SQLite is given an object, `{ $1: 7, $2: 'acme' }`, which is how Sequelize writes. Such a query for another tenant was reported and not blocked, and the correct one was reported as well. The same for `ownedBy`, which also reads values given partly by name and partly in order.
