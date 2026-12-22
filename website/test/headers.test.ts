import assert from 'node:assert/strict';
import { test } from 'node:test';
import { policyOf } from '../scripts/headers/policy.mjs';

test('a script of the page is allowed by its hash, once, and nothing else is', () => {
  const page = [
    '<script>go()</script><script id="a">go()</script>',
    '<script src="/a.js" async=""></script>',
    '<script type="application/ld+json">{"a":1}</script>',
  ].join('');
  const scripts = policyOf(page)
    .split('; ')
    .find((part: string) => part.startsWith('script-src'));
  assert.equal(scripts, "script-src 'self' 'sha256-5KYv+PUboo5h+0+YAtGRPbwv5d/QxzHslP4YGnUaxRw='");
});
