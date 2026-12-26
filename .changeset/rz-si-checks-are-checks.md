---
"pengesa": patch
---

`forge map` no longer says that a way in is checked when it is not. `app.use('/auth', authRoutes)`, a limiter and a schema counted as checks of the caller by their names; `app.use('/admin', check)` of Hono, which holds for `/admin` alone, counted for everything under it; the routers of one `createRouter()` shared their checks and lost their paths; and of a router mounted twice, one place with a check was enough. Such ways in now stand in the list to look at first, and `forge check --changed` can say `check gone` once for them: take the map as the new base with `forge map --lock`. A server action is also no longer mistaken for a name inside another function.
