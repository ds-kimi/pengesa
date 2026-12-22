import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { policyOf } from '../scripts/headers/policy.mjs';
import { out, pages, read } from './site.ts';

const { policies } = JSON.parse(readFileSync(join(out, '../headers.json'), 'utf8'));

test('headers.json has the policy of every page, and of the 404 page', () => {
  for (const { path, html } of pages) {
    const file = path === '/' ? 'index.html' : `${path.slice(1)}.html`;
    assert.equal(policies[file], policyOf(html), path);
  }
  assert.equal(policies['404.html'], policyOf(read('404.html')));
});

test('no page needs more than its policy allows', () => {
  for (const { path, html } of pages) {
    const markup = html.replace(/<script[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(markup, /<[^>]+ on[a-z]+="|<style|<iframe|="javascript:/, path);
  }
});

test('the security contact has an end within a year', () => {
  const text = read('.well-known/security.txt');
  const end = Date.parse(text.match(/^Expires: (.+)$/m)?.[1] ?? '');
  assert.match(text, /^Contact: https:\/\//);
  // Counted from the day that was built, which `SITE_BUILD_TIME` can change.
  const built = Date.parse(process.env.SITE_BUILD_TIME ?? new Date().toISOString());
  assert.ok(end > built && end <= built + 365 * 24 * 60 * 60 * 1000);
});
