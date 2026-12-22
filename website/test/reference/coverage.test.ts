import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ADVISORIES } from '../../../packages/rules/src/cve/ranges.ts';
import { exposure } from '../../../packages/rules/src/cve/versions.ts';
import { readSource } from '../../lib/docs/source.ts';
import { rulePlaces } from '../../lib/reference/places.ts';
import { ruleFacts } from '../../lib/reference/rules.ts';
import { sinceVersion } from '../../lib/reference/since.ts';
import { configExamples } from '../support/examples.ts';

const VERSION = /\d+\.\d+\.\d+(?:-[a-z]+\.\d+)?/g;
const ROW = /^\| (.*\d.*) \| (\d\S+) \|$/gm;

test('each rule is explained in one place, and nothing else is', () => {
  assert.deepEqual(rulePlaces.map(({ id }) => id).toSorted(), [...ruleFacts.keys()].toSorted());
});

test('the list of rules leads to the explanation of each', () => {
  const list = readSource({ file: 'docs/reference/rules.md' });
  for (const { id } of rulePlaces) {
    assert.ok(list.includes(`| [\`${id}\`](../rules/`), `${id} is not linked from the list`);
  }
});

test('each vulnerability with a rule has a page, and each page a rule', () => {
  const files = readdirSync('../docs/cve').filter((name) => name !== 'README.md');
  const ids = [...ruleFacts.keys()].filter((id) => id.startsWith('cve.'));
  assert.deepEqual(files.toSorted(), ids.map((id) => `${id.replace('.', '-')}.md`).toSorted());
  const known = new Set(ADVISORIES.map(({ cve }) => `${cve.toLowerCase()}.md`));
  assert.deepEqual([...known].toSorted(), files.toSorted());
});

for (const advisory of ADVISORIES) {
  const file = `docs/cve/${advisory.cve.toLowerCase()}.md`;
  test(`${file}: the versions of ${advisory.package} are those of the rule`, () => {
    const tables = readFileSync(`../${file}`, 'utf8').split(/^\| Installed /m);
    const name = advisory.package === 'next' ? '`next`' : '`react-server-dom-*`';
    const table = tables.find((part) => part.startsWith(name)) ?? '';
    const rows = [...table.matchAll(ROW)];
    for (const [, open = '', fixed] of rows) {
      for (const version of open.match(VERSION) ?? []) {
        assert.equal(exposure(version, advisory.ranges), 'vulnerable', version);
      }
      assert.equal(exposure(fixed, advisory.ranges), 'patched', fixed);
    }
    const stated = rows.map(([, , fixed]) => fixed);
    assert.deepEqual(
      stated,
      advisory.ranges.map(([, fixed]) => fixed),
    );
    assert.ok(readFileSync('../docs/cve/README.md', 'utf8').includes(advisory.cve));
  });
}

test('every rule page shows how to change the rule', () => {
  for (const { file } of rulePlaces) {
    assert.ok(
      configExamples.some((one) => one.file === file),
      file,
    );
  }
});

test('the first release of a rule comes from the tags', () => {
  assert.equal(sinceVersion('sqli.sink'), '0.2.0');
  assert.equal(sinceVersion('wave.scan'), '0.4.0');
  assert.equal(sinceVersion('no.such-rule'), undefined);
});
