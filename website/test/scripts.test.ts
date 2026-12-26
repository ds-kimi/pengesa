import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { scriptsIn } from '../scripts/budgets/scripts.mjs';

test('counts each script once, and not the ones for old browsers', () => {
  const html = `
    <script src="/a.js" async=""></script>
    <script src="/a.js" async=""></script>
    <script src="/old.js" noModule=""></script>
    <script>inline()</script>`;
  assert.deepEqual(scriptsIn(html), ['/a.js']);
});

test('the empty page of the budget is built with options that need no article', () => {
  const folder = mkdtempSync(join(tmpdir(), 'pengesa-baseline-'));
  const file = pathToFileURL(join(import.meta.dirname, '../scripts/next/options.ts')).href;
  const code = `console.log((await import('${file}')).options.output)`;
  try {
    const run = [process.execPath, ['--input-type=module', '-e', code]] as const;
    assert.equal(execFileSync(...run, { cwd: folder, encoding: 'utf8' }).trim(), 'export');
  } finally {
    rmSync(folder, { recursive: true });
  }
});
