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
  });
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
