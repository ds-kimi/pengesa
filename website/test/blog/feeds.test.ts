import assert from 'node:assert/strict';
import { test } from 'node:test';
import { neighboursIn, readingMinutes, relatedTo } from '../../lib/blog/around.ts';
import { jsonFeed } from '../../lib/blog/feed/json.ts';
import { rssFeed } from '../../lib/blog/feed/rss.ts';
import { postMarkdown } from '../../lib/blog/markdown.ts';
import { livePosts } from '../../lib/blog/posts.ts';
import { figuresSource } from '../../lib/blog/syntax/figures.ts';
import { blogWith, postText } from '../support/blog.ts';

const body = `import { Loom } from './loom.tsx';

Read [the limits](/docs/limits) and ![a mark](./mark.png).

<Note title="Careful">
  This stays, with [a link](/cve).
</Note>

<Loom description="Threads & what cuts them." />
`;
const root = blogWith({
  'new/index.mdx': postText({ title: 'Quotes <b> & "ends" ]]>', tags: '[node, sql]' }, body),
  'old/index.mdx': postText({ date: '2026-07-01', updated: '2026-08-01', tags: '[sql]' }),
  'other/index.mdx': postText({ date: '2026-07-02', tags: '[shell]' }),
});
const posts = livePosts(new Date('2027-02-01'), root);
const [latest] = posts;
assert.ok(latest);

/** Enough of XML for this file: names that open and close in order, and no loose sign. */
function assertWellFormed(xml: string): void {
  const open: string[] = [];
  const rest = xml.replace(
    /<\?xml [^>]*\?>|<(\/?)([\w:]+)((?: [\w:]+="[^"<]*")*) ?(\/?)>/g,
    (all, closes, name, _, empty) => {
      if (closes) assert.equal(open.pop(), name);
      else if (name && !empty) open.push(name);
      return all && '';
    },
  );
  assert.deepEqual(open, []);
  assert.doesNotMatch(rest, /[<>]|&(?!(?:amp|lt|gt|quot);)/);
}

test('the RSS feed is well formed, with what RSS 2.0 asks for', () => {
  const xml = rssFeed(posts);
  assertWellFormed(xml);
  assert.equal(xml.match(/<item>/g)?.length, 3);
  assert.match(xml, /<pubDate>Tue, 12 Jan 2027 08:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<title>Quotes &lt;b&gt; &amp; &quot;ends&quot; \]\]&gt;<\/title>/);
  assertWellFormed(rssFeed([]));
});

test('the JSON feed has the fields of version 1.1', () => {
  const feed = jsonFeed(posts);
  assert.equal(feed.version, 'https://jsonfeed.org/version/1.1');
  assert.deepEqual(
    feed.items.map(({ url }) => url.split('/').at(-1)),
    ['new', 'other', 'old'],
  );
  for (const item of feed.items) assert.ok(item.id && item.content_text && item.date_published);
  assert.equal(feed.items.at(-1)?.date_modified, '2026-08-01T07:00:00.000Z');
});

test('the Markdown of a post reads without its components', () => {
  const text = postMarkdown(latest, 'Kimi Kuc');
  assert.ok(text.startsWith('# Quotes <b> & "ends" ]]>\n\n> What the reader'));
  assert.match(text, /By Kimi Kuc, 12 January 2027\./);
  assert.match(text, /\[the limits\]\(https:\/\/pengesa\.dev\/docs\/limits\)/);
  assert.match(text, /!\[a mark\]\(https:\/\/pengesa\.dev\/media\/blog\/new\/mark\.png\)/);
  assert.match(text, /This stays, with \[a link\]\(https:\/\/pengesa\.dev\/cve\)\./);
  assert.match(text, /\*Figure: Threads & what cuts them\.\*/);
  assert.doesNotMatch(text, /import|<Note|<Loom|---/);
});

test('posts know what is around them', () => {
  assert.deepEqual(
    relatedTo(latest, posts).map(({ slug }) => slug),
    ['old'],
  );
  const { newer, older } = neighboursIn(posts, latest);
  assert.deepEqual([newer, older?.slug], [undefined, 'other']);
  // A draft is read again when its page is drawn: the same post, in another object.
  const again = { ...latest };
  assert.ok(!relatedTo(again, posts).includes(latest));
  assert.equal(neighboursIn(posts, again).older?.slug, 'other');
  assert.equal(
    readingMinutes(`${'word '.repeat(660)}\n\`\`\`js\n${'code '.repeat(900)}\n\`\`\`\n`),
    3,
  );
});

test('the figures of a post are listed by address, and only those of the posts given', () => {
  assert.match(
    figuresSource(posts),
    /'new\/loom\.tsx#Loom': dynamic\(\(\) => import\('.*\/new\/loom\.tsx'\)/,
  );
  assert.doesNotMatch(figuresSource(posts.slice(1)), /import\('\./);
});
