import assert from 'node:assert/strict';
import { test } from 'node:test';
import { site } from '../lib/site.ts';
import { pages, sitemap } from './site.ts';

const NEEDED: Record<string, string[]> = {
  WebSite: ['name', 'url'],
  SoftwareSourceCode: ['name', 'codeRepository', 'license', 'author'],
  TechArticle: ['headline', 'description', 'dateModified', 'author', 'image'],
  BlogPosting: ['headline', 'description', 'datePublished', 'dateModified', 'author', 'image'],
  BreadcrumbList: ['itemListElement'],
};

const today = new Date().toISOString().slice(0, 10);

for (const { path, data, html } of pages) {
  const things = data.flatMap((one) => (one['@graph'] as typeof data | undefined) ?? [one]);
  const day = sitemap.get(site.url + path);

  test(`${path}: structured data is whole and agrees with the page`, () => {
    for (const one of data) assert.equal(one['@context'], 'https://schema.org');
    for (const thing of things) {
      const needed = NEEDED[String(thing['@type'])];
      assert.ok(needed, `${thing['@type']} is not one we use`);
      for (const part of needed) assert.ok(thing[part], `${thing['@type']} has no ${part}`);
      if (thing.dateModified) assert.equal(thing.dateModified, day, 'the date of the sitemap');
    }
    const kinds = things.map((thing) => thing['@type']);
    assert.equal(kinds.includes('BreadcrumbList'), path !== '/' && path !== '/playground');
    if (/^\/(?:docs|cve)/.test(path)) {
      assert.ok(kinds.includes('TechArticle'));
      assert.match(html, new RegExp(`Updated (?:<!-- -->)?<time dateTime="${day}"`));
    }
  });

  test(`${path}: its date is one of the past`, () => {
    if (!sitemap.has(site.url + path)) return;
    assert.match(day ?? 'none', /^\d{4}-\d\d-\d\d$/);
    // `SITE_BUILD_TIME` can build another day.
    assert.ok(process.env.SITE_BUILD_TIME || (day ?? '') <= today, day);
  });
}
