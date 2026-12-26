import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { headersOf } from '../scripts/headers/headers.mjs';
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

test('a page in a folder has its policy under its address, on every system', () => {
  const out = mkdtempSync(join(tmpdir(), 'pengesa-headers-'));
  try {
    mkdirSync(join(out, 'docs/guides'), { recursive: true });
    writeFileSync(join(out, 'docs/guides/next.html'), '<script>go()</script>');
    assert.deepEqual(Object.keys(headersOf(out).policies), ['docs/guides/next.html']);
  } finally {
    rmSync(out, { recursive: true });
  }
});
