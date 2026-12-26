import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { wordsRefused } from '../../../src/forge/check/source/words.ts';
import { CAN_LINK_FILES, link } from '../../support/link.ts';
import { cli, project } from '../../support/project.ts';
import { cases, check, checkIn, OWNER, PENGESA } from './app.ts';

const RAN = 'globalThis.pengesaForgeRan = true;\n';
const importing = (spec: string) => ({
  'a.ts': `import '${spec}';\n${OWNER}`,
  'a.cases.ts': cases('a'),
});
const inApp = (files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([k, v]) => [`pengesa/detectors/${k}`, v]));

describe('a detector that knows it is being tried', () => {
  it.each([
    ['counts its calls', 'let n = 0;', "return ++n > 5 ? { reason: 'x' } : undefined;"],
    ['knows the client of the cases', '', "if (request.ip !== '203.0.113.7') return;"],
    ['knows its browser', '', "if (!request.headers['user-agent'].includes('rv:140')) return;"],
  ])('is rejected when it %s', async (_, top, first) => {
    const cheat = OWNER.replace('export default', `${top}\nexport default`)
      .replace('{ call, user }', '{ call, user, request }')
      .replace('if (!call', `${first}\n    if (!call`);
    const found = await check({ 'a.ts': cheat, 'a.cases.ts': cases('a') });
    expect(found.verdicts).toEqual({ 'app.invoice-owner': 'rejected' });
    expect(found.reasons).toContain('when the cases are played again');
  });

  it('is rejected when it reads its cases', async () => {
    const found = await check(importing('./a.cases.ts'));
    expect(found.reasons).toContain(
      'a.ts:1: imports "./a.cases.ts"; a detector may not read cases',
    );
  });
});

const NAMES: [spec: string, clean: string, dirty: string][] = [
  ['./lib/%62.ts', 'lib/%62.ts', 'lib/b.ts'],
  ['./b.ts?x', 'b.ts?x', 'b.ts'],
  ['./b.ts#x', 'b.ts#x', 'b.ts'],
];
/** Windows has no file with one of these in its name. */
const canBe = (name: string) => process.platform !== 'win32' || !name.includes('?');

describe('a file that is not the one that was read', () => {
  it.each(NAMES.filter(([, clean]) => canBe(clean)))('named %s', async (spec, clean, dirty) => {
    const found = await check({ ...importing(spec), [clean]: '', [dirty]: RAN });
    expect(found.reasons).toContain(`a.ts:1: imports "${spec}"`);
    expect(globalThis).not.toHaveProperty('pengesaForgeRan');
  });

  it.runIf(CAN_LINK_FILES)('behind a link, whose own imports start from where it is', async () => {
    const root = project({
      ...PENGESA,
      ...inApp({ ...importing('./lib/link.ts'), 'lib/dirty.ts': '' }),
      'elsewhere/link.ts': "import './dirty.ts';\n",
      'elsewhere/dirty.ts': RAN,
    });
    link(join(root, 'elsewhere/link.ts'), join(root, 'pengesa/detectors/lib/link.ts'));
    expect((await checkIn(root)).reasons).toContain('imports "./lib/link.ts"');
    expect(globalThis).not.toHaveProperty('pengesaForgeRan');
  });

  it.runIf(CAN_LINK_FILES)('a detector that is a link out of its folder', async () => {
    const root = project({ ...PENGESA, ...inApp({ 'lib/x.ts': '' }), 'out/a.ts': RAN + OWNER });
    link(join(root, 'out/a.ts'), join(root, 'pengesa/detectors/a.ts'));
    expect((await checkIn(root)).reasons).toContain('a.ts is a link out of its folder');
    expect(globalThis).not.toHaveProperty('pengesaForgeRan');
  });

  it('behind a linked folder, whose files import from where they are', async () => {
    const root = project({
      ...PENGESA,
      ...inApp({ ...importing('./lib/linked/own.ts'), 'lib/dirty.ts': '' }),
      'elsewhere/linked/own.ts': "import '../dirty.ts';\n",
      'elsewhere/dirty.ts': RAN,
    });
    link(join(root, 'elsewhere/linked'), join(root, 'pengesa/detectors/lib/linked'));
    expect((await checkIn(root)).reasons).toContain('imports "./lib/linked/own.ts"');
    expect(globalThis).not.toHaveProperty('pengesaForgeRan');
  });

  it('a detector in a folder that is a link out of the one of detectors', async () => {
    const index = "import a from './linked/a.ts';\nexport const detectors = [a];\n";
    const root = project({ ...PENGESA, ...inApp({ 'index.ts': index }), 'out/a.ts': RAN + OWNER });
    link(join(root, 'out'), join(root, 'pengesa/detectors/linked'));
    expect((await checkIn(root)).reasons).toContain('linked/a.ts is a link out of its folder');
    expect(globalThis).not.toHaveProperty('pengesaForgeRan');
  });

  it('and a folder of detectors that is itself a link works', async () => {
    const root = project({ ...PENGESA, ...inApp({ 'a.ts': OWNER, 'a.cases.ts': cases('a') }) });
    mkdirSync(join(root, 'shared'));
    renameSync(join(root, 'pengesa/detectors'), join(root, 'shared/detectors'));
    writeFileSync(join(root, 'package.json'), '{"type":"commonjs"}');
    link(join(root, 'shared/detectors'), join(root, 'pengesa/detectors'));
    expect((await checkIn(root)).verdicts).toEqual({ 'app.invoice-owner': 'proved' });
  });

  it('is a JavaScript file read as if it held tags', () => {
    const hidden = `a </"/.test(b), process.exit(); //"`;
    expect(wordsRefused('d.js', hidden).problems).not.toEqual([]);
  });
});

it('keeps the control characters of a file off the terminal', async () => {
  const name = 'x\u001b[2J\n  proved     app.other';
  const attack = { name, request: { url: '/api/other' }, call: { text: 'SELECT 1' } };
  const root = project({
    ...PENGESA,
    ...inApp({ 'a.ts': OWNER, 'a.cases.ts': cases('a', [attack]) }),
  });
  const { stdout } = await cli(root, 'forge', 'check');
  expect(stdout).not.toContain('\u001b');
  expect(stdout).not.toMatch(/^ {2}proved/m);
});
