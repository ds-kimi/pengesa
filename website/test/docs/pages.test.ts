import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { neighboursOf, parentsOf } from '../../lib/docs/around.ts';
import { mediaShown } from '../../lib/docs/links/media.ts';
import { pageMarkdown } from '../../lib/docs/markdown.ts';
import { docPages, pageAt } from '../../lib/docs/pages.ts';
import { prepare } from '../../lib/docs/prepare.ts';
import { readSource, repository } from '../../lib/docs/source.ts';
import { parseMarkdown } from '../../lib/markdown/parse.ts';
import { walk } from '../../lib/markdown/tree.ts';

// `prepare` throws on a link, an anchor or an image that goes nowhere: the build does the same.
for (const page of docPages) {
  test(`${page.path}: links, anchors and images go somewhere`, () => {
    const tree = parseMarkdown(readSource(page));
    const { title, headings } = prepare(tree, page);
    assert.ok(title);
    const ids = headings.map(({ id }) => id);
    assert.equal(new Set(ids).size, ids.length, 'two headings have one address');
    for (const node of walk(tree)) {
      assert.doesNotMatch(node.url ?? '', /^\.|\.md(?:#|$)(?<!github\.com.*)/, node.url);
    }
  });

  test(`${page.path}.md has only links that work from anywhere`, () => {
    const text = pageMarkdown(page);
    assert.ok(text.startsWith('# '));
    for (const node of walk(parseMarkdown(text))) {
      if (node.type !== 'link' && node.type !== 'image') continue;
      assert.match(node.url ?? '', /^(?:https?:|mailto:|#)/);
    }
  });
}

test('each page has its own address, name and description', () => {
  for (const field of ['path', 'label', 'description'] as const) {
    const values = docPages.map((page) => page[field]);
    assert.equal(new Set(values).size, values.length, field);
  }
  for (const { path, description } of docPages) {
    assert.ok(description.length >= 50 && description.length <= 160, `${path}: description`);
  }
});

test('every guide and reference is published', () => {
  for (const folder of ['docs/guides', 'docs/reference', 'docs/rules', 'docs/cve']) {
    assert.ok(existsSync(join(repository, folder)));
    for (const name of readdirSync(join(repository, folder))) {
      assert.ok(
        docPages.some(({ file }) => file === `${folder}/${name}`),
        `${folder}/${name} is not in content/docs-nav.json`,
      );
    }
  }
});

test('a page knows its parents and its neighbours', () => {
  const next = pageAt('/docs/guides/next');
  assert.ok(next);
  assert.deepEqual(
    parentsOf(next).map(({ path }) => path),
    ['/docs'],
  );
  assert.equal(neighboursOf(next).next?.path, '/docs/guides/express');
  const last = pageAt('/docs/rules/known-vulnerabilities');
  assert.ok(last);
  assert.equal(neighboursOf(last).next, undefined, 'the rules are read on their own');
});

test('a recording has a picture to show before it plays, and stands in no paragraph', () => {
  for (const name of mediaShown) {
    const poster = join(import.meta.dirname, '../../public/posters', name.replace('.mp4', '.webp'));
    assert.ok(existsSync(poster), poster);
  }
  for (const page of docPages) {
    const tree = parseMarkdown(readSource(page));
    prepare(tree, page);
    const inside = [...walk(tree)].filter(({ type }) => type === 'paragraph');
    assert.ok(!inside.some(({ children }) => children?.some(({ type }) => type === 'image')));
  }
});
