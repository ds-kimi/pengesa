import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { codeProblems } from '../../lib/blog/check/code.ts';
import { checkPosts } from '../../lib/blog/check/post.ts';
import { imageSize } from '../../lib/blog/media/size.ts';
import { blogWith, postText } from '../support/blog.ts';

const imports = {
  refused: [
    'node:fs',
    'fs',
    'react-dom',
    'next/headers',
    'https://example.com/a.js',
    '../other/scene.tsx',
    '../../../lib/site.ts',
    '../../../components/ui/../../lib/site.ts',
    '../../../node_modules/x/index.ts',
  ],
  allowed: [
    'react',
    './data.json',
    './part.tsx',
    './scene.module.css',
    '../../../components/ui/field/field.tsx',
    '../../../lib/check/judge.ts',
  ],
};

for (const from of imports.refused) {
  test(`a scene cannot import ${from}`, () => {
    for (const code of [`import a from '${from}';`, `export * from '${from}';`]) {
      assert.match(codeProblems('scene.tsx', code).join(), /1: imports/);
    }
    const root = blogWith({
      'post/index.mdx': postText({}, `import { A } from '${from}';\n\nText.\n`),
    });
    assert.match(checkPosts(root).join(), /only import \{ Name \}/);
  });
}

test('a scene can import what it needs', () => {
  for (const from of imports.allowed) {
    assert.deepEqual(codeProblems('scene.tsx', `import a from '${from}';`), [], from);
  }
});

const refused: [string, RegExp][] = [
  ["fetch('/x');", /uses fetch/],
  ["globalThis['fet' + 'ch']('/x');", /uses globalThis/],
  ["[]['constructor'];", /has the text 'constructor'/],
  ["import('./a.ts');", /import\(\)/],
  ["eval('1');", /uses eval/],
  ['new Function("1");', /uses Function/],
  ["require('fs');", /uses require/],
  ['process.env.HOME;', /uses process/],
  ["document.title = 'x';", /uses document/],
  ['const a = <iframe />;', /has a <iframe>/],
  ['const a = <img src="https://example.com/a.png" />;', /has a <img>/],
  ['const a = <p dangerouslySetInnerHTML={x} />;', /uses dangerouslySetInnerHTML/],
  ['const a = <a href="javascript:x()">x</a>;', /has an address/],
  ["const a = { background: 'url(https://example.com)' };", /has an address/],
  ['const a = `url(${b})`;', /has an address/],
  ['const a = { background: \'image-set("https://example.com/a.png" 1x)\' };', /has an address/],
  ['const a = <a href="https://example.com">x</a>;', /has an address/],
  ["const a = '//example.com/a.png';", /has an address/],
  ['const a = ;', /cannot be read/],
];

for (const [code, reason] of refused) {
  test(`refused in a scene: ${code}`, () => {
    assert.match(codeProblems('scene.tsx', code).join(), reason);
  });
}

test('the files beside a post are looked at too', () => {
  const files = {
    'post/index.mdx': postText({}, "import { A } from './scene.tsx';\n\n<A />\n"),
    'post/scene.tsx': "fetch('/x');\nexport const A = () => null;\n",
    'post/scene.module.css': 'a { background: url(https://example.com) }',
    'post/run.sh': 'ls',
    'post/fake.png': 'not an image',
  };
  const problems = checkPosts(blogWith(files)).join('\n');
  for (const reason of [
    /<A> needs a description/,
    /scene\.tsx:1: uses fetch/,
    /has url\(/,
    /run\.sh is not a kind/,
  ])
    assert.match(problems, reason);
});

const styles: [string, RegExp][] = [
  ['a { background: url(https://example.com) }', /has url\(/],
  ['a { background: image-set("https://example.com/a.png" 1x) }', /has image-set\(/],
  ['a { background: -webkit-image-set("https://example.com/a.png" 1x) }', /has image-set\(/],
  ['a { background: \\75 rl(https://example.com) }', /has url\(/],
  ['@\\69mport "https://example.com/a.css";', /has @import/],
];

for (const [css, reason] of styles) {
  test(`refused in a style: ${css}`, () => {
    const files = { 'post/index.mdx': postText(), 'post/scene.module.css': css };
    assert.match(checkPosts(blogWith(files)).join(), reason);
  });
}

test('a style can write a sign by its number', () => {
  const css = ".a::before { content: '\\2014'; }";
  const files = { 'post/index.mdx': postText(), 'post/scene.module.css': css };
  assert.deepEqual(checkPosts(blogWith(files)), []);
});

test('an image is a real one, and its size is read', () => {
  const mark = '../brand/mark-512.png';
  assert.deepEqual(imageSize(mark), { width: 512, height: 512 });
  assert.equal(imageSize('package.json'), undefined);
  const text = postText({}, '![The mark](./mark.png)\n');
  const files = { 'post/index.mdx': text, 'post/mark.png': readFileSync(mark) };
  assert.deepEqual(checkPosts(blogWith(files)), []);
  const fake = { ...files, 'post/mark.png': 'text that is long enough to be read as an image' };
  assert.match(checkPosts(blogWith(fake)).join(), /not a real PNG/);
  const silent = { ...files, 'post/index.mdx': text.replace('The mark', '') };
  assert.match(checkPosts(blogWith(silent)).join(), /no text for who cannot see it/);
});
