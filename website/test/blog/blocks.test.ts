import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { blockRules } from '../../lib/blog/blocks/rules.ts';
import { checkPosts } from '../../lib/blog/check/post.ts';
import { postSource } from '../../lib/blog/markdown.ts';
import { readPost } from '../../lib/blog/post/read.ts';
import { resultAt } from '../../lib/blog/words/slider.ts';
import { copied, highlight } from '../../lib/markdown/highlight.ts';
import { blogWith, postText } from '../support/blog.ts';

const source = readFileSync('content/blog/_blocks/index.mdx', 'utf8');
const { post } = readPost(source, '_blocks');
assert.ok(post);
const markdown = postSource(post);

test('the page of every block shows every block', () => {
  const missing = Object.keys(blockRules).filter((name) => !source.includes(`<${name}`));
  assert.deepEqual(missing, []);
});

const good =
  '{ "title": "T", "counts": "Cases", "source": { "name": "a", "url": "/docs/limits" }, "rows": [{ "name": "a", "value": 1 }] }';
const two = '<Tab title="a">x</Tab>\n<Tab title="b">y</Tab>';
const refused: [string, string, RegExp][] = [
  ['a kind that does not exist', '<Callout kind="loud">x</Callout>', /kind has to be one of note/],
  ['an attribute that does not exist', '<Note colour="red">x</Note>', /<Note> takes no colour/],
  ['a name that every object has', '<Note constructor="x">x</Note>', /takes no constructor/],
  ['a missing attribute', '<Quote>x</Quote>', /<Quote> needs by/],
  [
    'a text for a number',
    '<Slider label="a" min="1" max={2} start={1} />',
    /min has to be a number/,
  ],
  [
    'a result without its name',
    '<Slider label="a" min={1} max={2} start={1} results={[{ base: 1, each: 1 }]} />',
    /results has to be a list of 1 to 6/,
  ],
  ['a tab alone', '<Tab title="a">x</Tab>', /<Tab> is not inside its block/],
  [
    'a part in the wrong block',
    `<Compare>\n${two}\n</Compare>`,
    /<Compare> holds two or more <Side>/,
  ],
  ['a text between tabs', `<Tabs about="a">\n${two}\n\nLost.\n</Tabs>`, /nothing else/],
  ['one tab', '<Tabs about="a">\n<Tab title="a">x</Tab>\n</Tabs>', /two or more/],
  ['numbers that are not there', '<Chart file="./none.json" />', /no such file/],
  ['numbers of another folder', '<Chart file="../../a.json" />', /has to be \.\/name\.json/],
  ['numbers without a source', '<Chart file="./bare.json" />', /needs its source/],
];

for (const [name, text, reason] of refused) {
  test(`refused in a block: ${name}`, () => {
    const bare = good.replace('/docs/limits', 'javascript:x');
    const files = { 'post/index.mdx': postText({}, `Text.\n\n${text}\n`), 'post/bare.json': bare };
    assert.match(checkPosts(blogWith(files)).join('\n'), reason);
  });
}

test('a chart with its source passes, and so do tabs', () => {
  const text = `<Chart file="./a.json" />\n\n<Tabs about="a">\n${two}\n</Tabs>\n`;
  const files = { 'post/index.mdx': postText({}, text), 'post/a.json': good };
  assert.deepEqual(checkPosts(blogWith(files)), []);
});

const told: [string, RegExp][] = [
  ['the answers of the quiz', /- A value sent as a parameter \(wrong: The driver sends it apart/],
  ['the right one', /\(right: Without quotes around it/],
  ['a word and its meaning', /token \(The smallest part of a query/],
  ['the numbers of a chart', /\| Postgres 17 \| 911,085 \|/],
  ['the source of a chart', /Source: \[docs\/benchmarks\.md\]/],
  ['the slider as a table', /\| 50 \| 5,000 \|/],
  ['the places of a picture', /1\. The quote that ends the text too early\.\n2\. A condition/],
  ['the live check', /`' OR 1=1 --`\. Reported: the value became code\./],
  ['every tab', /\*\*better-sqlite3\*\*/],
  ['both sides of a change', /\*\*Before\*\*[\s\S]*\*\*After\*\*/],
  ['a task', /- \[ \] Each query has its values as parameters/],
  ['who said it', /> A query for the row of somebody else/],
];

for (const [name, text] of told) {
  test(`as Markdown, a post still says ${name}`, () => assert.match(markdown, text));
}

test('as Markdown, no component and no hole is left', () => {
  const prose = markdown.replace(/^\s*```[\s\S]*?^\s*```/gm, '');
  assert.doesNotMatch(prose, /<\/?[A-Z]|undefined|\{\w+\}|import /);
});

test('a slider claims no more than two decimals', () => {
  assert.equal(resultAt({ name: '', base: 0, each: 1 / 3 }, 1000), '333.33');
});

test('of a console, only what was typed is copied', () => {
  const text = '$ npm test\n3 passed\n$ npm run build';
  assert.equal(copied(text, 'console'), 'npm test\nnpm run build');
  assert.equal(copied(text, 'sh'), text);
  assert.deepEqual(
    highlight(text, 'console')
      .map(({ role }) => role)
      .slice(0, 3),
    ['comment', 'word', undefined],
  );
});

test('as Markdown, what a block holds is not indented any more', () => {
  const text = '<Checklist title="a">\n  <Task>One</Task>\n  <Task>Two</Task>\n</Checklist>';
  const tabs =
    '<Tabs about="a">\n  <Tab title="b">\n    - x\n      - y\n    - z\n  </Tab>\n</Tabs>';
  const read = readPost(postText({}, `${text}\n\n${tabs}\n`), 'post');
  assert.ok(read.post);
  const plain = postSource(read.post);
  assert.match(plain, /^- \[ \] One\n- \[ \] Two$/m);
  assert.match(plain, /^- x\n {2}- y\n- z$/m);
});
