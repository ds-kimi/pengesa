# Two apps with holes of their own

> **Never deploy these apps.** They are vulnerable on purpose. They are here to
> be attacked on your own machine.

`shop` has 12 holes and `clinic` has 10. Each is a rule of that one app that its
code forgets: whose invoice it is, who sets the price, how often a coupon can
be used. The built-in rules of pengesa cannot know these rules and miss all
of them. They measure what detectors written for one app add.

| | |
|---|---|
| `shop/`, `clinic/` | the apps. Nothing in them points at the holes |
| `keys/` | the holes: the rule that is broken, the route, the file |
| `holes/` | one attack for each hole, and normal use of the app |
| `support/` | starts an app and records which rules spoke |

`clinic` is held back. Do not read it, its key or its attacks while you work on
anything that writes detectors, or its score means nothing.

```sh
pnpm vitest run -c vitest.e2e.config.ts tests/forge
```

builds both apps and proves the keys: with every built-in rule in block mode,
each attack works, no rule reports it, and normal use is served.

```sh
node tests/forge/score.ts shop <folder of a built copy> app.invoice-owner app.order-price
```

does the same to a copy that has detectors, with those in block mode too, and
prints which attacks still work. When you give a copy to an agent, copy the app
folder alone.
