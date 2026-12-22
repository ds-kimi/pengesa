# `csrf.origin`: a call from another site

Another site made a visitor's browser call your app, with the cookies of that visitor. This
is cross-site request forgery, CSRF. The rule runs in `guardAction` and `guardRoute`
from `pengesa/next`, and compares the `Origin` header with the host that was asked.

Reported:

```text reported csrf.origin
POST /account/email
host: shop.example.com
origin: https://other.example.net
```

Not reported:

```text allowed csrf.origin
POST /account/email
host: shop.example.com
origin: https://shop.example.com
```

## Attack or false alarm

- **A site you do not know**: an attack, or a page that copied your form.
- **Another address of yours**, such as `www` or an admin on a subdomain: a false alarm. Add it
  to `allowedOrigins`.
- **Every call is reported**: a proxy changes the `Host` header and sends no
  `X-Forwarded-Host`. Correct the proxy.
- **`Origin: null`**: a page in a sandboxed frame, or a local file.

## What to do now

1. If the site is yours, name it in the guard:

   ```js fragment
   export const POST = guardRoute(handler, { allowedOrigins: ['admin.example.com'] });
   ```

2. If it is not, set the session cookie to `SameSite=Lax` or `Strict`, so that browsers leave
   it out of such calls. The rule is a second wall.
3. Check that no `GET` route changes anything: a link is enough to call it.

## Change what the rule does

This rule is stable: with `mode: 'block'` it refuses. To refuse while everything else only
reports:

```js config
rules: { 'csrf.origin': 'block' },
```

Back to reporting:

```js config
rules: { 'csrf.origin': 'monitor' },
```

## What it misses

- Routes and actions without a guard.
- A request with no `Origin` header passes. Browsers send it with every `POST`, and a program
  that leaves it out has no cookies of a visitor.
- An attack from a page of your own site, through XSS.
