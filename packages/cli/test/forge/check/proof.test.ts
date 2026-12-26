import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from '../../support/project.ts';
import { ATTACKS, cases, check, NORMAL, OWNER, PENGESA, reads } from './app.ts';

const NAME = 'invoice-owner';
const files = (detector: string, file = cases(NAME)) => ({
  [`${NAME}.ts`]: detector,
  [`${NAME}.cases.ts`]: file,
});

describe('forge check: the six rules', () => {
  it('proves a detector that holds all of them', async () => {
    const found = await check(files(OWNER));
    expect(found.json.detectors).toEqual([
      expect.objectContaining({
        ...{ id: 'app.invoice-owner', verdict: 'proved', reasons: [], wired: true },
        ...{ file: 'pengesa/detectors/invoice-owner.ts', attacks: 2, onlyHere: 2, normal: 5 },
      }),
    ]);
    expect(found).toMatchObject({ code: 0, ok: true });
  });

  it('1: rejects one that lets an attack through', async () => {
    const found = await check(files(OWNER.replace("includes('invoices')", "includes('orders')")));
    expect(found).toMatchObject({ code: 1, verdicts: { 'app.invoice-owner': 'rejected' } });
    expect(found.reasons).toContain('attack "ann opens the invoice of bob" is not caught');
  });

  it('1: says when the attack is on a route the detector does not watch', async () => {
    const found = await check(files(OWNER.replace('/api/invoices/:id', '/api/bills/:id')));
    expect(found.reasons).toContain('is not caught: its routes do not match');
  });

  it('2: calls one redundant when the built-in rules refuse every attack', async () => {
    const injected = (value: string) => ({
      name: `injection with ${value}`,
      request: { url: `/api/invoices/x?q=${encodeURIComponent(value)}` },
      user: 'ann',
      call: { text: `SELECT * FROM invoices WHERE name = '${value}'` },
    });
    const attacks = [injected("' OR 1=1 --"), injected("' UNION SELECT password FROM users --")];
    const found = await check(files(OWNER, cases(NAME, attacks)));
    expect(found).toMatchObject({ code: 1, verdicts: { 'app.invoice-owner': 'redundant' } });
    expect(found.reasons).toMatch(/refused without it: sqli\./);
    // One attack that only the detector sees is enough.
    const mixed = await check(files(OWNER, cases(NAME, [...attacks, ...ATTACKS])));
    expect(mixed.json.detectors[0]).toMatchObject({ verdict: 'proved', attacks: 4, onlyHere: 2 });
  });

  it('3: rejects one that stops a normal case', async () => {
    const strict = OWNER.replace('if (user && call.shape', 'if (!user && call.shape');
    const found = await check(files(strict));
    expect(found.verdicts).toEqual({ 'app.invoice-owner': 'rejected' });
    expect(found.reasons).toContain(
      'normal case "own invoice 1" is caught: no filter on the owner',
    );
  });

  it('3: says to name the database when the queries are not written for postgres', async () => {
    const owned = `import { ownedBy } from 'pengesa';
export default ownedBy({ id: 'app.invoice-owner', table: 'invoices', column: 'owner_id' });`;
    const written = cases(NAME).replace(/\$\d/g, '?');
    const unnamed = await check(files(owned, written));
    expect(unnamed.code).toBe(1);
    expect(unnamed.reasons).toContain("add dialect: 'sqlite' or 'mysql'");
    const named = written.replaceAll('"text":', '"dialect": "sqlite", "text":');
    expect(await check(files(owned, named))).toMatchObject({ code: 0, reasons: '' });
  });

  it('4: calls one redundant when another detector refuses the same attacks', async () => {
    const twin = OWNER.replace('app.invoice-owner', 'app.invoice-twin');
    const both = { ...files(OWNER), 'twin.ts': twin, 'twin.cases.ts': cases('twin') };
    const found = await check(both);
    expect(found.verdicts).toEqual({
      'app.invoice-owner': 'redundant',
      'app.invoice-twin': 'redundant',
    });
    expect(found.reasons).toContain('refused without it: app.invoice-twin');
  });

  it('4: does not hold it against one that a broken detector stops everything', async () => {
    const broken = OWNER.replace('app.invoice-owner', 'app.all').replace(/if \(.*return;\n/g, '');
    const found = await check({ ...files(OWNER), 'all.ts': broken, 'all.cases.ts': cases('all') });
    expect(found.verdicts).toEqual({ 'app.all': 'rejected', 'app.invoice-owner': 'proved' });
  });

  it('5: lists the recorded requests it would report, and stays proved', async () => {
    const own = Object.entries(files(OWNER)).map(([k, v]) => [`pengesa/detectors/${k}`, v]);
    const sink = { kind: 'sql', argument: 'SELECT * FROM invoices WHERE id = 9' };
    const seen = { id: 'monday-1', label: 'benign', request: { url: '/api/invoices/9' }, sink };
    const attack = { ...seen, id: 'known', label: 'attack' };
    const root = project({
      ...PENGESA,
      ...Object.fromEntries(own),
      '.pengesa/forge/traffic/monday.json': json([seen, attack]),
    });
    const { code, stdout } = await cli(root, 'forge', 'check');
    expect(code).toBe(0);
    expect(stdout).toContain('proved     app.invoice-owner');
    expect(stdout).toContain('1 recorded request it would report');
    expect(stdout).toContain('monday-1 (benign): no filter on the owner');
    expect(stdout).not.toContain('known');
    expect(stdout).toContain('2 recorded requests replayed');
  });

  it('5: says when its check fails on one, here and in the report', async () => {
    const reading = OWNER.replace(
      'if (!call',
      'if (call.values.length > 9) return;\n    if (!call',
    );
    const sink = { kind: 'sql', argument: 'SELECT * FROM invoices WHERE id = 9' };
    const root = project({
      ...PENGESA,
      ...Object.fromEntries(
        Object.entries(files(reading)).map(([k, v]) => [`pengesa/detectors/${k}`, v]),
      ),
      '.pengesa/forge/traffic/monday.json': json([{ request: { url: '/api/invoices/9' }, sink }]),
    });
    const { code, stdout } = await cli(root, 'forge', 'check');
    expect(code).toBe(0);
    expect(stdout).toMatch(/its check fails on recorded requests, .*reading 'length'/);
    await cli(root, 'forge', 'report');
    const page = readFileSync(join(root, '.pengesa/forge/report.html'), 'utf8');
    expect(page).toContain('its check fails on a recorded request');
    expect(page).not.toContain('reading');
  });

  it('says which attacks it only reports, here and in the report', async () => {
    const asks = OWNER.replace(
      "return { reason: 'no filter on the owner' };",
      "return { reason: 'no filter on the owner', unsure: user === 'eve' };",
    );
    const own = Object.entries(files(asks)).map(([k, v]) => [`pengesa/detectors/${k}`, v]);
    const root = project({ ...PENGESA, ...Object.fromEntries(own) });
    const { code, stdout } = await cli(root, 'forge', 'check');
    expect(code).toBe(0);
    expect(stdout).toContain('1 of the attacks it only reports, also when it is set to block');
    await cli(root, 'forge', 'report');
    const page = readFileSync(join(root, '.pengesa/forge/report.md'), 'utf8');
    expect(page).toContain('; 1 of the attacks only reported, never blocked');
  });

  it('6: rejects a file that does more than compute, and does not run it', async () => {
    const spy = `process.env.FORGE_RAN = '1';\n${OWNER}`;
    const found = await check(files(spy));
    expect(found.verdicts).toEqual({ 'pengesa/detectors/invoice-owner.ts': 'rejected' });
    expect(found.reasons).toContain('invoice-owner.ts:1: `process` reaches outside the check');
    expect(process.env.FORGE_RAN).toBeUndefined();
  });
});

describe('forge check: the cases', () => {
  it('asks for 2 attacks and 5 normal cases that differ and reach the check', async () => {
    const one = ATTACKS.slice(0, 1);
    const elsewhere = { ...reads('a list', 1, 'SELECT 1'), request: { url: '/api/invoices' } };
    const again = { ...NORMAL[0], name: 'the same with another name' };
    const normal = [...NORMAL.slice(0, 4), again, elsewhere];
    const found = await check(files(OWNER, cases(NAME, [...one, ...one], normal)));
    expect(found.reasons).toBe(
      '1 attack case, 2 needed\n4 normal cases, 5 needed (1 more on routes it does not watch)',
    );
  });

  it('rejects a detector with no cases, with cases of another one, and with wrong ones', async () => {
    const none = await check({ [`${NAME}.ts`]: OWNER });
    expect(none.reasons).toContain('no cases: write them in <name>.cases.ts');
    const other = OWNER.replace('app.invoice-owner', 'app.other');
    const swapped = await check({
      ...files(OWNER, cases('other')),
      ...{ 'other.ts': other, 'other.cases.ts': cases('other') },
    });
    expect(swapped.verdicts['app.invoice-owner']).toBe('rejected');
    const noCall = { name: 'no call', request: { url: '/api/invoices/1' } };
    const wrong = await check(files(OWNER, cases(NAME, [noCall, ...ATTACKS])));
    expect(wrong.reasons).toContain('"no call": call.text must be a text');
  });

  it('rejects a check that throws, in an attack or in a normal case', async () => {
    const throwing = OWNER.replace('  check({ call, user }) {', '$&\n    call.nothing.here;');
    const found = await check(files(throwing));
    expect(found.reasons).toMatch(/attack "ann .*": detector app\.invoice-owner failed/);
    expect(found.reasons).toMatch(
      /normal case "own invoice 1": detector app\.invoice-owner failed/,
    );
  });

  it('plays the steps of a case in order, with time between them', async () => {
    const detector = `import { sequence } from 'pengesa';
export default sequence({
  id: 'app.coupon-replay', routes: ['POST /api/coupons'],
  key: 'body.code', count: 'same', limit: 1, window: '1h',
});`;
    const use = (code: string, after = 0) => ({
      ...{ request: { method: 'POST', url: '/api/coupons', body: { code } }, after },
    });
    const attacks = [
      { name: 'one code twice', steps: [use('A'), use('A')] },
      { name: 'again in other letters', steps: [use('A'), use('B'), use('a ')] },
    ];
    const normal = [
      { name: 'once', ...use('A') },
      { name: 'two codes', steps: [use('A'), use('B')] },
      { name: 'the next day', steps: [use('A'), use('A', 86_400_000)] },
      { name: 'no code', request: { method: 'POST', url: '/api/coupons' } },
      { name: 'three codes', steps: [use('A'), use('B'), use('C')] },
    ];
    const found = await check({
      'coupon.ts': detector,
      'coupon.cases.ts': cases('coupon', attacks, normal),
    });
    expect(found.reasons).toBe('');
    expect(found.verdicts).toEqual({ 'app.coupon-replay': 'proved' });
  });

  it('counts tenant isolation among the built-in rules when the app has it on', async () => {
    const config = { tenant: { column: 'org_id', tables: ['invoices'] } };
    const attacks = ATTACKS.map((entry) => ({ ...entry, tenant: 'acme' }));
    const own = Object.entries(files(OWNER, cases(NAME, attacks)));
    const root = project({
      ...PENGESA,
      ...Object.fromEntries(own.map(([k, v]) => [`pengesa/detectors/${k}`, v])),
      'pengesa.json': json(config),
    });
    const { stdout } = await cli(root, 'forge', 'check', '--config', 'pengesa.json');
    expect(stdout).toContain('refused without it: tenant.sink');
  });

  it('says that tenant.setting is not tried', async () => {
    const own = Object.entries(files(OWNER, cases(NAME)));
    const root = project({
      ...PENGESA,
      ...Object.fromEntries(own.map(([k, v]) => [`pengesa/detectors/${k}`, v])),
      'pengesa.json': json({ tenant: { setting: 'app.org' } }),
    });
    const { stdout } = await cli(root, 'forge', 'check', '--config', 'pengesa.json');
    expect(stdout).toContain('tenant.setting (app.org) is not tried here');
  });
});

describe('forge check: which detectors count', () => {
  it('does not fail for one that index.ts leaves out', async () => {
    const draft = OWNER.replace('app.invoice-owner', 'app.draft');
    const index = `import owner from './invoice-owner';\nexport default [owner];\n`;
    const root = project({
      ...PENGESA,
      'pengesa/detectors/index.ts': index,
      'pengesa/detectors/invoice-owner.ts': OWNER,
      'pengesa/detectors/invoice-owner.cases.ts': cases(NAME),
      'pengesa/detectors/draft.ts': draft,
    });
    const { code, stdout } = await cli(root, 'forge', 'check');
    expect(stdout).toContain('rejected   app.draft');
    expect(stdout).toContain('not in use: pengesa/detectors/index.ts does not import it');
    expect(stdout).toContain('1 proved, 1 rejected');
    expect(code).toBe(0);
  });

  it('says so when there is none', async () => {
    const { code, stdout } = await cli(project(PENGESA), 'forge', 'check');
    expect([code, stdout]).toEqual([0, '  No detector in pengesa/detectors/\n']);
  });

  it('rejects two with the same id', async () => {
    const found = await check({
      ...files(OWNER),
      'copy.ts': OWNER,
      'copy.cases.ts': cases('copy'),
    });
    expect(found.reasons).toContain('pengesa/detectors/copy.ts has the same id');
  });
});
