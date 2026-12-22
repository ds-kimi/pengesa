import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rssFeed } from '../../lib/blog/feed/rss.ts';
import { blogPages } from '../../lib/blog/pages.ts';
import { dayAfter, goesLive, isDay } from '../../lib/blog/post/dates.ts';
import { livePosts } from '../../lib/blog/posts.ts';
import { blogWith, postText } from '../support/blog.ts';

const minute = 60_000;

// Paris is one hour ahead of UTC in winter and two in summer. In 2027 the clocks change on
// 28 March and on 31 October, both at 01:00 UTC, before nine in the morning.
const mornings = {
  '2027-01-12': '2027-01-12T08:00:00Z',
  '2027-03-27': '2027-03-27T08:00:00Z',
  '2027-03-28': '2027-03-28T07:00:00Z',
  '2027-07-14': '2027-07-14T07:00:00Z',
  '2027-10-30': '2027-10-30T07:00:00Z',
  '2027-10-31': '2027-10-31T08:00:00Z',
};

for (const [day, time] of Object.entries(mornings)) {
  test(`a post of ${day} goes live at nine in Paris, and not a minute before`, () => {
    const root = blogWith({ 'one/index.mdx': postText({ date: day }) });
    assert.equal(+goesLive(day), Date.parse(time));
    const at = (moment: number) => livePosts(new Date(moment), root).length;
    assert.deepEqual([at(Date.parse(time) - minute), at(Date.parse(time) + minute)], [0, 1]);
  });
}

test('a post to come and a draft are in no page and no feed', () => {
  const root = blogWith({
    'live/index.mdx': postText({ title: 'This one is live', tags: '[seen]' }),
    'later/index.mdx': postText({ title: 'This one is later', date: '2027-01-13', tags: '[soon]' }),
    'draft/index.mdx': postText({ title: 'This is a draft', date: undefined, draft: 'true' }),
    '_example/index.mdx': postText({ title: 'This is the example', date: '2020-01-01' }),
  });
  const posts = livePosts(new Date('2027-01-12T12:00:00Z'), root);
  assert.deepEqual(
    blogPages(posts).map(({ path }) => path.join('/')),
    ['', 'live', 'tags/seen', 'authors/ds-kimi'],
  );
  assert.doesNotMatch(rssFeed(posts), /later|draft|example|soon/i);
});

test('a day is a real one', () => {
  assert.ok(isDay('2028-02-29'));
  for (const wrong of ['2027-02-29', '2027-13-01', '2027-1-2', 'tomorrow', '2027-01-12T09:00']) {
    assert.ok(!isDay(wrong), wrong);
  }
  assert.equal(dayAfter('2027-12-31', 1), '2028-01-01');
});
