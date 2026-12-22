import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { site } from '../lib/site.ts';
import { out, pages, read, sitemap } from './site.ts';

const words = (text: string) => text.match(/[\p{L}\p{N}]{3,}/gu) ?? [];

/** The words of a page that a person reads: not its menus, its controls or its code for machines. */
function shown(html: string): string {
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  return main
    .replace(/<span class="visually-hidden">[^<]*<\/span>/g, ' ')
    .replace(/Edit on GitHub<\/a>(?:<span>Updated .*?<\/time>)?/g, ' ')
    .replace(/<p [^>]*id="[^"]*-hint">[^<]*/g, ' ')
    .replace(
      /<(script|nav|button|label|legend|noscript|svg|footer|select|template)[ >][\s\S]*?<\/\1>/g,
      ' ',
    )
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#?\w+;/g, ' ');
}

for (const { path, html } of pages) {
  const file = path === '/' ? 'index.md' : `${path.slice(1)}.md`;

  test(`${path}: ${file} is announced and says the same`, () => {
    assert.match(html, new RegExp(`type="text/markdown" href="${site.url}/${file}"`));
    const text = read(file);
    assert.match(text, /^# .+\n/);
    const said = new Set(words(text));
    const page = words(shown(html));
    const missing = page.filter((word) => !said.has(word));
    const share = missing.length / page.length;
    assert.ok(share < 0.08, `${(share * 100).toFixed(1)}% is not in it: ${missing.slice(0, 30)}`);
  });

  test(`${path}: the links of ${file} go somewhere`, () => {
    for (const [, address = ''] of read(file).matchAll(/\]\((https:\/\/pengesa\.dev[^)#\s]*)/g)) {
      const { pathname } = new URL(address);
      assert.ok(pathname === '/' || existsSync(join(out, pathname)), address);
    }
  });
}

test('llms.txt leads to every page, and llms-full.txt has the documentation', () => {
  const text = read('llms.txt');
  for (const address of sitemap.keys()) {
    const { pathname } = new URL(address);
    const file = pathname === '/' ? '/index.md' : `${pathname}.md`;
    assert.ok(text.includes(`(${site.url}${file}): `), file);
  }
  const full = read('llms-full.txt');
  for (const { path } of pages.filter((page) => /^\/(?:docs|cve)/.test(page.path))) {
    assert.ok(full.includes(read(`${path.slice(1)}.md`).trim()), path);
  }
});

test('changes.json has each address of the sitemap', () => {
  const changes = JSON.parse(readFileSync(join(out, '../changes.json'), 'utf8'));
  assert.deepEqual(Object.keys(changes), [...sitemap.keys()]);
  assert.ok(!existsSync(join(out, 'changes.json')));
});
