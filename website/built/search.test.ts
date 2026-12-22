import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { site } from '../lib/site.ts';
import { out, pages, read, sitemap } from './site.ts';

const hidden = (page: (typeof pages)[number]) => page.meta.get('robots')?.includes('noindex');

for (const { path, title, meta, canonical, html } of pages) {
  test(`${path}: title, description, address and picture`, () => {
    const description = meta.get('description') ?? '';
    // The title of an article is what its author wrote, and `pnpm post check` holds it to 70.
    const most = html.includes('"BlogPosting"') ? 70 : 60;
    assert.ok(title.length >= 10 && title.length <= most, `title of ${title.length}: ${title}`);
    assert.ok(description.length >= 50 && description.length <= 160, `${description.length}`);
    assert.equal(canonical, new URL(path, site.url).href.replace(/\/$/, ''));
    assert.equal(html.match(/<h1[ >]/g)?.length, 1, 'one h1');
    assert.equal(meta.get('og:description'), description);
    const picture = meta.get('og:image') ?? '';
    assert.ok(picture.startsWith(site.url), picture);
    const png = readFileSync(join(out, new URL(picture).pathname));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    assert.ok(meta.get('og:image:alt'));
  });
}

test('no two pages have one title or one description', () => {
  for (const values of [
    pages.map(({ title }) => title),
    pages.map(({ meta }) => meta.get('description')),
  ]) {
    assert.deepEqual(
      values.filter((value, at) => values.indexOf(value) !== at),
      [],
    );
  }
});

test('the sitemap has every page but those that ask not to be indexed', () => {
  const expected = pages.filter((page) => !hidden(page)).map(({ path }) => site.url + path);
  assert.deepEqual([...sitemap.keys()].toSorted(), expected.toSorted());
  assert.ok(pages.every((page) => !hidden(page) || page.path.startsWith('/blog/tags/')));
  assert.match(read('404.html'), /<meta name="robots" content="noindex/);
});

test('SEO.md says what the pages say', () => {
  const table = readFileSync(join(out, '../SEO.md'), 'utf8');
  for (const { path, title, meta } of pages) {
    if (path.startsWith('/blog/')) continue;
    const row = table.split('\n').find((line) => line.startsWith(`| \`${path}\` |`)) ?? '';
    const said = `| ${title.replace(/ · pengesa$/, '')} | ${meta.get('description')} |`;
    assert.ok(row.endsWith(said), `${path}: SEO.md needs ${said}`);
  }
});

test('robots.txt lets everybody in and names the sitemap', () => {
  const robots = read('robots.txt');
  assert.match(robots, /^User-Agent: \*\nAllow: \/$/m);
  assert.doesNotMatch(robots, /disallow/i);
  assert.match(robots, new RegExp(`^Sitemap: ${site.url}/sitemap.xml$`, 'm'));
  assert.ok(existsSync(join(out, 'sitemap.xml')));
});
