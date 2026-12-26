import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cases, check, OWNER, reads } from './app.ts';

const GOOD = { 'a.ts': OWNER, 'a.cases.ts': cases('a') };
const OTHER = OWNER.replace('app.invoice-owner', 'app.other');

describe('forge check: a detector in use that it cannot prove is not passed over', () => {
  it('one that index.ts holds itself', async () => {
    const index = `import { trap } from 'pengesa';
import a from './a';
export default [a, trap({ id: 'app.trap', paths: ['/x'] })];`;
    const found = await check({ ...GOOD, 'index.ts': index });
    expect(found).toMatchObject({ code: 1, verdicts: { 'app.invoice-owner': 'proved' } });
    expect(found.reasons).toContain('`trap` makes a detector here');
  });

  it('one in a folder below', async () => {
    const index = "import a from './a';\nimport b from './more/b';\nexport default [a, b];";
    const files = { ...GOOD, 'index.ts': index, 'more/b.ts': OTHER };
    const found = await check(files);
    expect(found).toMatchObject({ code: 1, verdicts: { 'app.other': 'rejected' } });
    expect(found.reasons).toContain('no cases');
  });

  const named = `${OTHER.replace('export default', 'export const b =')}export default b;\n`;
  it.each([
    ['by its name', "import { b } from './more/b';\nexport default [a, b];", 'more/b.ts'],
    [
      'with all of its file',
      "import * as b from './more/b';\nexport default [a, ...Object.values(b)];",
      'more/b.ts',
    ],
    ['from outside', "import b from '../b';\nexport default [a, b];", '../b.ts'],
  ])('one that index.ts takes %s', async (_, rest, file) => {
    const index = `import a from './a';\n${rest}`;
    const found = await check({ ...GOOD, 'index.ts': index, [file]: named });
    expect(found.code).toBe(1);
    expect(found.reasons).toContain('`defineDetector` makes a detector here');
    expect(found.json.detectors[1]).toMatchObject({ file: posix.join('pengesa/detectors', file) });
  });

  it('one that index.ts takes from a list in a folder below', async () => {
    const index =
      "import a from './a';\nimport { all } from './more';\nexport default [a, ...all];";
    const list = "import b from './b';\nexport const all = [b];";
    const files = { ...GOOD, 'index.ts': index, 'more/index.ts': list, 'more/b.ts': OTHER };
    expect(await check(files)).toMatchObject({ code: 1 });
  });

  it('but one in a folder below with its cases is proved, by whatever name it comes', async () => {
    const index =
      "import a from './a';\nimport { default as b } from './more/b';\nexport default [a, b];";
    const bills = (text: string) => text.replaceAll('invoices', 'bills');
    const files = { 'more/b.ts': bills(OTHER), 'more/b.cases.ts': bills(cases('b')) };
    const found = await check({ ...GOOD, 'index.ts': index, ...files });
    expect(found).toMatchObject({ code: 0, verdicts: { 'app.other': 'proved' } });
  });

  it('one in a folder below when there is no index', async () => {
    const files = { 'bills/a.ts': OWNER, 'bills/a.cases.ts': cases('a') };
    expect(await check(files)).toMatchObject({
      code: 0,
      verdicts: { 'app.invoice-owner': 'proved' },
    });
    const made = `import { trap } from 'pengesa';\nexport default trap({ id: 'app.trap', paths: ['/x'] });`;
    const found = await check({ ...GOOD, 'more/deep/trap.ts': made });
    expect(found).toMatchObject({ code: 1, verdicts: { 'app.trap': 'rejected' } });
    expect(found.reasons).toContain('no cases');
    const named = `${made.replace('export default', 'const a =')}\nexport default a;`;
    expect(await check({ ...GOOD, 'more/trap.ts': named })).toMatchObject({ code: 1 });
    const bundled = await check({ ...GOOD, 'more/trap.tsx': made });
    expect(bundled.reasons).toContain('name it .ts, .mts, .js or .mjs');
  });

  it('but a helper there is none', async () => {
    const helper = `import { trap } from 'pengesa';\nexport default (path: string) => trap({ id: 'app.trap', paths: [path] });`;
    const found = await check({ ...GOOD, 'lib/trap.ts': helper, 'lib/on.ts': 'export default 1;' });
    expect(found).toMatchObject({ code: 0, verdicts: { 'app.invoice-owner': 'proved' } });
  });

  it('one with an ending that Node does not run', async () => {
    const index = "import a from './a';\nimport b from './b';\nexport default [a, b];";
    const found = await check({ ...GOOD, 'index.ts': index, 'b.tsx': OTHER });
    expect(found).toMatchObject({ code: 1 });
    expect(found.reasons).toContain('name it .ts, .mts, .js or .mjs');
  });

  it('and a helper of index.ts is not taken for one', async () => {
    const index =
      "import a from './a';\nimport { on } from './lib/on';\nexport default on ? [a] : [];";
    const found = await check({ ...GOOD, 'index.ts': index, 'lib/on.ts': 'export const on = 1;' });
    expect(found).toMatchObject({ code: 0, ok: true });
    const own = 'export const on = trap(1);\nfunction trap(a: number) { return a; }';
    expect(await check({ ...GOOD, 'index.ts': index, 'lib/on.ts': own })).toMatchObject({
      code: 0,
    });
  });
});

describe('forge check: a detector that index.ts imports', () => {
  const other = { 'b.ts': OTHER, 'b.cases.ts': cases('b', [], []) };
  it.each([
    ['and forgets to list', "import b from './b';\nexport default [a]; // b"],
    ['for its effects only', "import './b';\nexport default [a];"],
  ])('%s is not in use', async (_, rest) => {
    const index = `import a from './a';\n${rest}`;
    const found = await check({ ...GOOD, ...other, 'index.ts': index });
    expect(found).toMatchObject({ code: 0, verdicts: { 'app.other': 'rejected' } });
    expect(found.json.detectors).toMatchObject([{ wired: true }, { wired: false }]);
  });

  it.each([
    [
      'in a list of its own',
      "import b from './b';\nconst more = [b];\nexport default [a, ...more];",
    ],
    ['by another name', "import { default as b } from './b';\nexport default [a, b];"],
    ['with all of its file', "import * as b from './b';\nexport default [a, b.default];"],
    ['and hands on', "export { default as b } from './b';\nexport default [a];"],
  ])('%s is in use', async (_, rest) => {
    const index = `import a from './a';\n${rest}`;
    expect(await check({ ...GOOD, ...other, 'index.ts': index })).toMatchObject({ code: 1 });
  });
});

it('forge check: a draft that index.ts leaves out makes no other one redundant', async () => {
  const twin = { 'twin.ts': OTHER, 'twin.cases.ts': cases('twin') };
  const index = "import a from './a';\nexport default [a];";
  const found = await check({ ...GOOD, ...twin, 'index.ts': index });
  expect(found).toMatchObject({ code: 0, verdicts: { 'app.invoice-owner': 'proved' } });
});

describe('forge check: cases that JSON cannot tell apart or write', () => {
  const source = (attacks: string) =>
    cases('a').replace(/"attacks": \[[\s\S]*?\n {2}\]/, `"attacks": ${attacks}`);

  it('counts two that differ by a regular expression or a number JSON has no word for', async () => {
    const one = JSON.stringify(reads('x', 1, 'SELECT * FROM invoices'));
    const values = ['/a/', '/b/', 'NaN', 'Infinity'].map(
      (value) => `{ ...${one}, call: { text: 'SELECT * FROM invoices', values: [${value}] } }`,
    );
    const found = await check({ ...GOOD, 'a.cases.ts': source(`[${values.join(',')}]`) });
    expect(found.json.detectors[0]).toMatchObject({ verdict: 'proved', attacks: 4 });
  });

  it('rejects the detector, and goes on, when a body cannot be sent', async () => {
    const body =
      "{ name: 'x', request: { url: '/api/invoices/1', body: { a: 1n } }, call: { text: '' } }";
    const files = {
      ...GOOD,
      'b.ts': OTHER,
      'b.cases.ts': source(`[${body}]`).replace('./a', './b'),
    };
    const found = await check(files);
    expect(found.verdicts).toEqual({ 'app.invoice-owner': 'proved', 'app.other': 'rejected' });
    expect(found.reasons).toContain('a case cannot be played');
  });
});
