# `code.sink`: a value became JavaScript code

The app was about to compile text with `Function` or `vm`, and a value of the request was
more than data in it. `eval` is checked too, once you
[hook it](../guides/configuration.md#install-options).

Reported. The value closes the string, and the rest is code:

```text reported code-a-001
GET /render?name="; return process.env; "

return ""; return process.env; ""
```

Not reported. The value stays inside its string:

```text allowed code-b-002
GET /render?name=O'Brien & Sons

return "O'Brien & Sons"
```

## Attack or false alarm

- **`process`, `require` or `constructor` in the value**: an attack that wants your server.
- **A calculator or a formula field** that compiles what people type: the rule is right about
  what happens. Whether it is an attack depends on the formula.
- **A playground made to run code**: a false alarm, if the code runs somewhere harmless.

## What to do now

1. Do not build code from text. Pass the value as an argument:

   ```js fragment
   // before: new Function(`return "Hello ${name}"`)()
   const hello = (name) => `Hello ${name}`;
   ```

2. For formulas, use a parser that only knows numbers and operators. `vm` is
   [not a wall](https://nodejs.org/api/vm.html): the documentation of Node says so.
3. If the rule only reported, the code ran. Treat the server as open: look at what it did,
   and change the secrets it could read.

## Change what the rule does

Refuse to compile the text:

```js config
rules: { 'code.sink': 'block' },
```

Back to reporting, or let one route through:

```js config
rules: { 'code.sink': 'monitor' },
allow: [{ path: '/playground/run', rules: ['code.sink'] }],
```

## What it misses

- One plain word: with `return ${name}`, the value `process` gives the whole object.
- `eval`, until you hook it.
- `setTimeout` with a string, `import()` of a `data:` address, and worker threads.

The details are in [limits](../limits.md#javascript-code).
