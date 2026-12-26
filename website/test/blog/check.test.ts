import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPosts } from '../../lib/blog/check/post.ts';
import { livePosts } from '../../lib/blog/posts.ts';
import { blogWith, postText } from '../support/blog.ts';

const body = (text: string) => postText({}, text);

test('a good post passes, and so does the example', () => {
  const text =
    'Text with [a link](/docs/limits#false-positives), <kbd>Esc</kbd>.\n\n{/* a comment */}\n\n<Note title="So">Read.</Note>\n';
  assert.deepEqual(checkPosts(blogWith({ 'good/index.mdx': body(text) })), []);
  assert.deepEqual(checkPosts(), []);
});

const fields: [string, Record<string, string | undefined>, RegExp][] = [
  ['no title', { title: undefined }, /title is missing/],
  ['no description', { description: undefined }, /description is missing/],
  ['a short description', { description: 'Too short' }, /description has to be a text of 50/],
  ['no text for the cover', { cover: undefined }, /cover is missing/],
  ['no date', { date: undefined }, /date is missing: only a draft/],
  ['a day that does not exist', { date: '2027-02-30' }, /date has to be a day/],
  ['an update before its date', { updated: '2027-01-11' }, /updated is 2027-01-11, before/],
  ['no tag', { tags: '[]' }, /tags has to be one to four/],
  ['a tag with a capital', { tags: '[Node]' }, /tags has to be one to four/],
  ['an unknown kit', { kit: 'neon' }, /kit has to be one of weave/],
  ['an unknown author', { author: 'nobody-here' }, /nobody-here.json is missing/],
  ['an author that is a path', { author: '../ds-kimi' }, /not a GitHub name/],
  ['a field that does not exist', { colour: 'red' }, /colour is not a field/],
  ['a field that every object has', { constructor: 'x' }, /constructor is not a field/],
  ['a draft that is not yes or no', { draft: 'maybe' }, /draft has to be true or false/],
  ['a field left to do', { title: 'TODO: find a title' }, /still says TODO/],
];

for (const [name, change, reason] of fields) {
  test(`refused: ${name}`, () => {
    const root = blogWith({ 'post/index.mdx': postText(change) });
    assert.match(checkPosts(root).join('\n'), reason);
  });
}

const texts: [string, string, RegExp][] = [
  ['a script', '<script>go()</script>', /<script> is not a block/],
  ['a frame', '<iframe src="https://example.com" />', /<iframe> is not a block/],
  ['a fragment', '<>text</>', /<> is not a block/],
  ['an event handler', '<kbd onClick="go()">x</kbd>', /attribute onClick is not allowed/],
  ['a style', '<kbd style="color:red">x</kbd>', /attribute style is not allowed/],
  [
    'raw HTML in an attribute',
    '<Note dangerouslySetInnerHTML={{ __html: "x" }}>x</Note>',
    /not allowed/,
  ],
  ['attributes from an object', '<Note {...{ a: 1 }}>x</Note>', /one by one/],
  ['a function in an attribute', '<Note title={() => 1}>x</Note>', /title has to be data/],
  ['a call in an attribute', '<Note title={fetch("/x")}>x</Note>', /title has to be data/],
  [
    'a file read at build',
    '{process.mainModule.require("fs").readFileSync("/etc/hosts")}',
    /braces hold data/,
  ],
  ['a call inside a template', '{`${fetch("https://example.com")}`}', /braces hold data/],
  ['a getter in an object', '<Note title={{ get a() { return 1; } }}>x</Note>', /has to be data/],
  ['an export', 'export const now = Date.now();', /only import/],
  ['a remote image', '![A cat](https://example.com/cat.png)', /has to be \.\/name\.png/],
  [
    'a remote image whose address is written below',
    '![A cat][cat]\n\n[cat]: https://example.com/cat.png',
    /\[cat\] has to have its address beside it/,
  ],
  ['an image that is not there', '![A cat](./cat.png)', /cat\.png is not in the folder/],
  ['a script address', '[go](javascript:alert(1))', /has to start with https/],
  ['an address without https', '[go](http://example.com)', /has to start with https/],
  ['an address of another host', '[go](//example.com)', /has to start with https/],
  ['a link to no page', '[go](/docs/nothing)', /\/docs\/nothing is not a page/],
  ['a link to no heading', '[go](/docs/limits#nothing)', /has no heading #nothing/],
  ['a link to no post', '[go](/blog/nothing)', /there is no post nothing/],
  ['a second title', '# Title', /headings of the text start with ##/],
  ['a text that cannot be read', '<Note>', /cannot be read/],
];

for (const [name, text, reason] of texts) {
  test(`refused in the text: ${name}`, () => {
    const root = blogWith({ 'post/index.mdx': body(`First line.\n\n${text}\n`) });
    assert.match(checkPosts(root).join('\n'), reason);
  });
}

test('a mistake is named with its file and its line', () => {
  const [problem] = checkPosts(blogWith({ 'post/index.mdx': body('One.\n\n# Two\n') }));
  assert.match(problem ?? '', /^content\/blog\/post\/index\.mdx:13: /);
});

test('two posts of one day are refused, also when one is a draft', () => {
  const root = blogWith({ 'a/index.mdx': postText(), 'b/index.mdx': postText({ draft: 'true' }) });
  assert.deepEqual(checkPosts(root), ['2027-01-12 is taken twice: a, b']);
});

test('a post cannot lead to one that is not live yet', () => {
  const later = postText({ date: '2027-01-20' });
  const files = { 'a/index.mdx': body('[next](/blog/b)\n'), 'b/index.mdx': later };
  assert.match(checkPosts(blogWith(files)).join(), /b is not live yet when this one is/);
});

test('a folder has a plain name and an index.mdx', () => {
  assert.match(
    checkPosts(blogWith({ 'My_Post/index.mdx': postText() })).join(),
    /name of the folder/,
  );
  assert.match(checkPosts(blogWith({ 'tags/index.mdx': postText() })).join(), /name of the folder/);
  assert.match(checkPosts(blogWith({ 'empty/data.json': '{}' })).join(), /has no index.mdx/);
});

test('a mistake stops the build, not only the check', () => {
  const root = blogWith({ 'post/index.mdx': postText({ description: undefined }) });
  assert.throws(() => livePosts(new Date(), root), /content\/blog\/post: description is missing/);
});
