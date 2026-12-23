import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveImage } from '../../lib/docs/links/media.ts';
import { resolveLink } from '../../lib/docs/links/resolve.ts';
import { type DocPage, pageAt } from '../../lib/docs/pages.ts';

const forge = pageAt('/docs/guides/forge') as DocPage;
const github = 'https://github.com/ds-kimi/pengesa';

test('a link to a published document goes to its page', () => {
  assert.equal(resolveLink('recipes.md', forge), '/docs/guides/recipes');
  assert.equal(
    resolveLink('../limits.md#database-drivers', forge),
    '/docs/limits#database-drivers',
  );
  assert.equal(resolveLink('#prove-a-detector', forge), '#prove-a-detector');
  assert.equal(resolveLink('../../README.md#quick-start', forge), '/docs/quick-start');
});

test('a link to code goes to the release, and to another document to main', () => {
  assert.match(
    resolveLink('../../packages/core/package.json', forge),
    /\/blob\/v\d+\.\d+\.\d+\/packages\/core\/package\.json$/,
  );
  assert.equal(resolveLink('../bypass-log.md', forge), `${github}/blob/main/docs/bypass-log.md`);
  assert.equal(
    resolveLink('../../README.md#what-it-does-not-do', forge),
    `${github}/blob/main/README.md#what-it-does-not-do`,
  );
});

test('a broken link, anchor or image stops the build', () => {
  assert.throws(() => resolveLink('gone.md', forge), /gone\.md/);
  assert.throws(() => resolveLink('recipes.md#gone', forge), /no such heading/);
  assert.throws(() => resolveLink('#gone', forge), /no such heading/);
  assert.throws(() => resolveImage('../media/gone.gif', 'text', forge.file), /gone/);
  assert.throws(() => resolveImage('../media/demo.gif', '', forge.file), /cannot see/);
});
