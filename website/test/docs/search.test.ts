import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchEntries } from '../../lib/search/entries.ts';
import { searcher } from '../../lib/search/rank.ts';

const search = searcher(searchEntries());

// What somebody types, and the place that answers it. It has to be in the first three.
const questions = {
  'How do I turn blocking on?': '/docs/guides/monitor-to-block#5-turn-blocking-on-rule-by-rule',
  'a normal user was blocked': '/docs/guides/troubleshooting#a-normal-user-was-blocked',
  'protect a server action in Next.js': '/docs/guides/next#server-actions-and-route-handlers',
  'does it slow down my app': '/docs/benchmarks#what-does-it-cost',
  'redis rate limit': '/docs/guides/rate-limit-stores#redis',
  'one tenant sees the data of another': '/docs/guides/recipes#one-tenant-reading-another',
  'use it on Cloudflare Workers': '/docs/guides/hono#on-cloudflare-workers-bun-and-deno',
  'nothing is reported': '/docs/guides/troubleshooting#nothing-is-reported',
  'allow a route for a false positive':
    '/docs/guides/configuration#allow-entries-for-false-positives',
  nestjs: '/docs/guides/express#nestjs',
};

for (const [question, answer] of Object.entries(questions)) {
  test(`finds: ${question}`, () => {
    const found = search(question, 3).map(({ entry }) => entry.href);
    assert.ok(found.includes(answer), found.join(', '));
  });
}

test('finds a word that is half typed, and says where it is in the text', () => {
  const [first] = search('ioredi');
  assert.equal(first?.entry.href, '/docs/guides/rate-limit-stores#redis');
  assert.match(first?.extract[1] ?? '', /ioredis/);
});

test('answers nothing to nothing, or to a word nobody wrote', () => {
  assert.deepEqual(search('  '), []);
  assert.deepEqual(search('how do I'), []);
  assert.deepEqual(search('zzzzz'), []);
});
