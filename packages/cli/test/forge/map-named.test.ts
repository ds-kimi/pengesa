import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { cli, json, project } from '../support/project.ts';

const SETTINGS = 'pengesa/forge.json';
const CALL = "fetch('https://a.test')";

function appOf(uses: string, checks: unknown, files: Record<string, string>): string {
  const manifest = json({ name: 'x', dependencies: { [uses]: '1.0.0' } });
  return project({ 'package.json': manifest, [SETTINGS]: json({ checks }), ...files });
}

const checksOf = ({ ways }: ForgeMap) =>
  Object.fromEntries(ways.map(({ id, checks }) => [id, checks]));

/** The checks of one Next.js route whose file is `code`. */
function onRoute(checks: string[], code: string, more: Record<string, string> = {}) {
  const map = buildMap(appOf('next', checks, { 'app/api/a/route.ts': code, ...more }), 'x');
  return checksOf(map)['GET /api/a'];
}

describe('checks named in pengesa/forge.json', () => {
  it.each<[string, string, string[]]>([
    [
      'called in the handler',
      `export const GET = () => { demand('x'); return ${CALL}; };`,
      ['demand'],
    ],
    [
      'awaited with a type',
      `export const GET = async () => { await demand<User>(); };`,
      ['demand'],
    ],
    ['around the handler', `export const GET = demand(async () => ${CALL});`, ['demand']],
    ['a method', `export const GET = () => { this.access.demand(); };`, ['demand']],
    ['of an object made there', `export const GET = () => { new Access().demand(); };`, ['demand']],
    [
      'imported under another name',
      `import { demand as need } from './x';\nexport const GET = () => { need(); };`,
      ['demand'],
    ],
    [
      'next to one known by its name',
      `export const GET = async () => { (await getSession()).demand(); };`,
      ['getSession', 'demand'],
    ],
    ['only mentioned', `export const GET = () => { log(demand); };`, []],
    ['only made', `export const GET = () => { new demand(); };`, []],
    ['a longer name', `export const GET = () => { demandReport(); };`, []],
    [
      'in a comment and a text',
      `export const GET = () => { /* demand() */ log('demand()'); };`,
      [],
    ],
  ])('are seen or not: %s', (_, code, seen) => {
    expect(onRoute(['demand'], code)).toEqual(seen);
  });

  it('are followed through the functions of the app', () => {
    const code = `import { invoices } from '../../../lib/invoices';\nexport const GET = () => invoices.all();`;
    const lib = `import { demand } from './access';\nexport const invoices = { all() { demand(); return ${CALL}; } };`;
    expect(onRoute(['demand'], code, { 'lib/invoices.ts': lib })).toEqual(['demand']);
  });

  it('with a dot, are only those of that object', () => {
    const code = (object: string) => `export const GET = () => { ${object}.check(); };`;
    expect(onRoute(['access.check'], code('access'))).toEqual(['access.check']);
    expect(onRoute(['access.check'], code('app.access'))).toEqual(['access.check']);
    expect(onRoute(['access.check'], code('form'))).toEqual([]);
  });

  it('win over the names that are never taken for a check', () => {
    expect(onRoute([], 'export const GET = () => { useAuthConfig(); };')).toEqual([]);
    expect(onRoute(['useAuthConfig'], 'export const GET = () => { useAuthConfig(); };')).toEqual([
      'useAuthConfig',
    ]);
  });

  it('are named once when the name already says it', () => {
    expect(onRoute(['requireUser'], 'export const GET = () => { requireUser(); };')).toEqual([
      'requireUser',
    ]);
  });

  it('are seen on routers, groups of routes and options', () => {
    const express = `import express from 'express';
const app = express();
app.get('/open', () => ${CALL});
app.get('/one', gate, () => ${CALL});
app.get('/two', gate('admin'), () => ${CALL});
app.use('/in', gate);
app.get('/in/three', () => ${CALL});`;
    expect(checksOf(buildMap(appOf('express', ['gate'], { 'a.ts': express }), 'x'))).toEqual({
      'GET /open': [],
      'GET /one': ['gate'],
      'GET /two': ['gate'],
      'GET /in/three': ['gate'],
    });
    const fastify = `import Fastify from 'fastify';
const app = Fastify();
app.route({ method: 'GET', url: '/a', preHandler: [gate], handler: () => ${CALL} });
app.get('/b', { onRequest: gate }, () => ${CALL});`;
    expect(checksOf(buildMap(appOf('fastify', ['gate'], { 'a.ts': fastify }), 'x'))).toEqual({
      'GET /a': ['gate'],
      'GET /b': ['gate'],
    });
  });

  it('take a way in off the first list, and the map says how far each name goes', async () => {
    const root = appOf('next', ['demand', 'gone'], {
      'app/api/a/route.ts': `export const GET = () => { demand(); return ${CALL}; };`,
      'app/api/b/route.ts': `export const GET = () => ${CALL};`,
    });
    const { stdout } = await cli(root, 'forge', 'map', '--no-write');
    expect(stdout).toContain('Look here first: 1 way in');
    expect(stdout).toContain(`Checks named in ${SETTINGS}: demand (1 way in), gone (none)`);
    expect(stdout).toContain(`Checks named in ${SETTINGS} that no way in calls: gone.`);
    const { stdout: page } = await cli(root, 'forge', 'map', '--no-write', '--markdown');
    expect(page).toContain('demand (1 way in), gone (none).');
  });

  it('change nothing in the map of an app that names none', async () => {
    const files = { 'app/api/b/route.ts': `export const GET = () => ${CALL};` };
    const root = project({ 'package.json': json({ dependencies: { next: '1' } }), ...files });
    expect(buildMap(root, 'x')).not.toHaveProperty('named');
    const { stdout } = await cli(root, 'forge', 'map', '--no-write');
    expect(stdout).toContain(`List them in ${SETTINGS}`);
  });

  it.each([
    ['{', 'not valid JSON'],
    ['[]', 'must hold an object'],
    ['{"check":["a"]}', 'unknown option "check"'],
    ['{"checks":"demand"}', 'must be a list'],
    ['{"checks":["demand()"]}', '"demand()" in "checks" is not the name'],
    ['{"checks":[""]}', 'is not the name'],
    ['{"checks":[1]}', 'is not the name'],
  ])('stop the command when the file is wrong: %s', async (text, said) => {
    const root = project({ 'package.json': '{}', [SETTINGS]: text });
    const { code, stderr } = await cli(root, 'forge', 'map');
    expect([code, stderr]).toEqual([1, expect.stringContaining(said)]);
  });
});

describe('the lock and the checks an app names', () => {
  const ROUTE = 'app/api/a/route.ts';
  const CODE = `import { demand } from '../../../lib/access';
export const POST = () => { demand('edit'); return ${CALL}; };
`;
  const files = { [ROUTE]: CODE, 'lib/access.ts': 'export function demand(what: string) {}\n' };
  const check = (root: string) => cli(root, 'forge', 'check', '--changed');

  it('fails when one is gone', async () => {
    const root = appOf('next', ['demand'], files);
    await cli(root, 'forge', 'map', '--lock');
    expect((await check(root)).code).toBe(0);
    writeFileSync(join(root, ROUTE), CODE.replace("demand('edit'); ", ''));
    const { code, stdout } = await check(root);
    expect([code, stdout]).toEqual([1, expect.stringContaining('check gone: demand')]);
  });

  it('fails when the name is taken out of the list', async () => {
    const root = appOf('next', ['demand'], files);
    await cli(root, 'forge', 'map', '--lock');
    writeFileSync(join(root, SETTINGS), '{}');
    expect(await check(root)).toMatchObject({
      code: 1,
      stdout: expect.stringContaining('check gone: demand'),
    });
  });

  it('says when it was made before the check had a name', async () => {
    const root = appOf('next', [], files);
    await cli(root, 'forge', 'map', '--lock');
    writeFileSync(join(root, SETTINGS), json({ checks: ['demand'] }));
    const before = await check(root);
    expect(before.stdout).toContain('was made before these checks were named: demand');
    expect(before.code).toBe(0);
    const list = await cli(root, 'forge', 'map', '--changed', '--json');
    expect(JSON.parse(list.stdout)).toMatchObject({ changes: [], unlocked: ['demand'] });
    await cli(root, 'forge', 'map', '--lock');
    expect((await check(root)).stdout).not.toContain('was made before');
    expect(readFileSync(join(root, 'pengesa/map.lock.json'), 'utf8')).toContain('"demand"');
  });
});
