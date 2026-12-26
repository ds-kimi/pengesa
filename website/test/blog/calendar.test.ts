import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkPosts } from '../../lib/blog/check/post.ts';
import { readPosts } from '../../lib/blog/post/read.ts';
import { createPost, freeKit } from '../../scripts/post/create.ts';
import { comingDays, lostDays, ownPull } from '../../scripts/post/days.ts';
import { type Get, openClaims } from '../../scripts/post/github.ts';
import { blogWith, postText } from '../support/blog.ts';

// The shape of the answers of api.github.com, cut to the fields around those that are read.
const answers = JSON.parse(readFileSync('test/blog/github.json', 'utf8')) as Record<
  string,
  unknown
>;
const recorded: Get = async (address) => {
  const path = address.replace('https://api.github.com/repos/ds-kimi/pengesa', '');
  return path in answers ? Response.json(answers[path]) : new Response('{}', { status: 404 });
};
const claim = { day: '2027-01-13', slug: 'a-stranger', pull: 41, by: 'someone' };
const morning = new Date('2027-01-12T07:59:00Z');
const root = blogWith({ 'mine/index.mdx': postText() });
const posts = readPosts(root);

test('an open pull request takes its day, and nothing else in it does', async () => {
  assert.deepEqual(await openClaims(recorded), [claim]);
});

test('without the network, or with too many questions, there is no answer', async () => {
  const offline: Get = () => Promise.reject(new TypeError('fetch failed'));
  const limited: Get = async () => new Response('{}', { status: 403 });
  assert.deepEqual([await openClaims(offline), await openClaims(limited)], [undefined, undefined]);
});

test('the coming days say who has them', () => {
  assert.deepEqual(comingDays(posts, [claim], morning, 3), [
    { day: '2027-01-12', taken: 'mine' },
    { day: '2027-01-13', taken: 'a-stranger, pull request #41 by someone' },
    { day: '2027-01-14' },
  ]);
  const later = new Date('2027-01-12T08:01:00Z');
  assert.equal(comingDays(posts, [], later, 1)[0]?.day, '2027-01-13', 'nine has passed');
});

test('the pull request opened first keeps the day', () => {
  const other = { ...claim, day: '2027-01-12' };
  const own = { ...claim, day: '2027-01-12', slug: 'mine', pull: 50 };
  assert.match(lostDays(posts, [other, own], 50).join(), /mine: 2027-01-12 is taken by a-stranger/);
  assert.deepEqual(lostDays(posts, [other, { ...own, pull: 40 }], 40), []);
  assert.equal(lostDays(posts, [other]).length, 1, 'not opened yet: it comes last');
  assert.deepEqual(lostDays(posts, [{ ...other, slug: 'mine' }]), [], 'the same post');
});

test('a post that is merged keeps its day, whatever a pull request asks for', () => {
  const other = { ...claim, day: '2027-01-12' };
  assert.deepEqual(lostDays(posts, [other], ownPull('refs/heads/main')), []);
  // Somebody else's, opened later: the merged post is in its copy too.
  assert.deepEqual(lostDays(posts, [other], ownPull('refs/pull/50/merge')), []);
  assert.equal(ownPull(undefined), undefined, 'not in CI');
});

test('the name of a file cannot write a line of its own in the log of CI', async () => {
  const filename = 'website/content/blog/a\n::error::b/index.mdx';
  const files = [{ filename, status: 'added', patch: '+date: 2027-01-13' }];
  const get: Get = async (address) =>
    Response.json(address.includes('/files') ? files : [{ number: 41, user: null }]);
  assert.deepEqual(await openClaims(get), []);
});

test('a day that does not exist is not a claim, and stops nobody else', async () => {
  const filename = 'website/content/blog/a-stranger/index.mdx';
  const files = [{ filename, status: 'added', patch: '+date: 2027-99-99' }];
  const get: Get = async (address) =>
    Response.json(address.includes('/files') ? files : [{ number: 41, user: null }]);
  assert.deepEqual(await openClaims(get), []);
});

test('a new post has a free day, a look of its own, and passes the check', () => {
  const copy = blogWith({ 'mine/index.mdx': postText() });
  const example = Object.fromEntries(
    ['index.mdx', 'scene.tsx', 'scene.module.css'].map((name) => [
      `_example/${name}`,
      readFileSync(join('content/blog/_example', name)),
    ]),
  );
  const start = blogWith(example);
  const { slug, day } = createPost("Why O'Brien “passes” $1", readPosts(start), [], start);
  assert.equal(slug, 'why-obrien-passes-1');
  assert.deepEqual(checkPosts(start), []);
  const { post } = readPosts(start).find((one) => one.slug === slug) ?? {};
  assert.deepEqual([post?.title, post?.date, post?.draft], ["Why O'Brien “passes” $1", day, true]);
  assert.throws(() => createPost("Why O'Brien passes 1", [], [], start), /is there already/);
  assert.notEqual(freeKit(readPosts(copy), '2027-01-13'), 'weave');
  assert.ok(existsSync(join(start, 'content/blog', slug, 'scene.tsx')));
});
