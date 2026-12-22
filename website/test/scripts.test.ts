import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scriptsIn } from '../scripts/budgets/scripts.mjs';

test('counts each script once, and not the ones for old browsers', () => {
  const html = `
    <script src="/a.js" async=""></script>
    <script src="/a.js" async=""></script>
    <script src="/old.js" noModule=""></script>
    <script>inline()</script>`;
  assert.deepEqual(scriptsIn(html), ['/a.js']);
});
