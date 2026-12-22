import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nameCode } from '../../lib/markdown/code.ts';
import { nameHeadings, slug } from '../../lib/markdown/headings.ts';
import { highlight } from '../../lib/markdown/highlight.ts';
import { parseMarkdown } from '../../lib/markdown/parse.ts';

test('headings get the addresses that GitHub gives them', () => {
  assert.equal(slug('D16. Blocking at a sink: `sql`, `fs`'), 'd16-blocking-at-a-sink-sql-fs');
  assert.equal(slug('Templates, prototype pollution, JNDI'), 'templates-prototype-pollution-jndi');
  const names = nameHeadings(parseMarkdown('# A\n\n## Same\n\n## Same'));
  assert.deepEqual(
    names.map(({ id }) => id),
    ['a', 'same', 'same-1'],
  );
});

test('a first line that is only a path names the code, and leaves it', () => {
  assert.deepEqual(nameCode('// app/api/[id]/route.ts\nexport {};', 'ts'), {
    name: 'app/api/[id]/route.ts',
    text: 'export {};',
  });
  const remark = '// instrumentation.ts, in Next.js\nexport {};';
  assert.deepEqual(nameCode(remark, 'ts'), { name: 'TypeScript', text: remark });
  assert.equal(nameCode('npx pengesa doctor').name, 'Terminal');
});

test('colours change no character', () => {
  const code = "const a = 'x <b>' + `y`; // done\n";
  const pieces = highlight(code, 'ts');
  assert.equal(pieces.map(({ text }) => text).join(''), code);
  assert.equal(pieces.find(({ text }) => text.includes('done'))?.role, 'comment');
  assert.deepEqual(highlight('anything', 'nothing'), [{ text: 'anything' }]);
});
