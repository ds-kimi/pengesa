import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StatusSnapshot } from '@pengesa/node/internal';
import { describe, expect, it } from 'vitest';
import { cli, installed, json, project } from './support/project.ts';

const PRELOAD = "import { install } from 'pengesa/node';\ninstall({ mode: 'block' });\n";
const express = (start: string, extra: Record<string, string> = {}) =>
  project({
    'package.json': json({ scripts: { start }, dependencies: { express: '5.0.0' } }),
    ...extra,
  });

async function doctor(root: string, over: Partial<StatusSnapshot>) {
  const status = {
    ...{ schema: 1, pid: process.pid, root, version: '0.0.0', startedAt: '', updatedAt: '' },
    ...{ config: {}, mode: 'monitor', forcedByEnv: false, trustProxy: false, rateLimits: 0 },
    ...{ store: 'memory', hooks: [], callsWithoutContext: 0 },
    ...{ requests: { seen: 2, forwarded: 0 }, requestRules: 30, ...over },
  };
  writeFileSync(join(root, 's.json'), JSON.stringify(status));
  return cli(root, 'doctor', '--status', 's.json');
}

describe('doctor when pengesa was never loaded', () => {
  it('says that no script loads the file init wrote', async () => {
    const root = express('node server.js', { 'pengesa.mjs': PRELOAD });
    const { stdout } = await cli(root, 'doctor', '--status', 'none');
    expect(stdout).toContain('note  pengesa.mjs is there, but no script of package.json loads it');
    const loaded = express('node --import ./pengesa.mjs server.js', { 'pengesa.mjs': PRELOAD });
    expect((await cli(loaded, 'doctor', '--status', 'none')).stdout).not.toContain('no script');
  });

  it('says that Next.js has no file to start it from, also when it is in the wrong folder', async () => {
    const root = project({
      'package.json': json({ dependencies: { next: '16.5.3' } }),
      ...installed('next', '16.5.3'),
      'src/app/page.js': '',
      'instrumentation.js': "import { register } from 'pengesa/next';",
    });
    const { stdout } = await cli(root, 'doctor', '--status', 'none');
    expect(stdout).toContain('Not set up: there is no src/instrumentation.js');
  });
});

describe('doctor on a running app that is less protected than it looks', () => {
  it('repeats the warnings of the startup line', async () => {
    const warnings = ['rules["shel.sink"] is set to \'block\', but no rule has that id.'];
    const { code, stdout } = await doctor(express('x'), { warnings });
    expect(code).toBe(1);
    expect(stdout).toContain(`WARN  ${warnings[0]}`);
  });

  it('says when no request rule runs, and where to get them', async () => {
    const { stdout } = await doctor(express('x'), { requestRules: 0 });
    expect(stdout).toContain('note  no request rules');
    expect(stdout).toContain('from pengesa/express instead of install()');
    expect((await doctor(express('x'), {})).stdout).not.toContain('no request rules');
  });

  it('shows an allow entry that skips the sink rules as well', async () => {
    const allow = [{ path: '/user' }, { path: '/b', rules: ['sqli.sink'] }];
    const { stdout } = await doctor(express('x'), { config: { allow } });
    expect(stdout).toContain('note  allow[0] skips every rule on /user');
    expect(stdout).not.toContain('allow[1]');
  });

  it('warns when the detectors of the project were not passed', async () => {
    const root = express('x', { 'pengesa/detectors/owner.js': 'export default {};' });
    const { code, stdout } = await doctor(root, {});
    expect(code).toBe(1);
    expect(stdout).toContain(
      'WARN  none runs, although the project has pengesa/detectors/owner.js',
    );
    const off = await doctor(root, { config: { rules: { 'app.owner': 'off' } } });
    expect(off.stdout).not.toContain('none runs');
  });

  it('warns when one of them was not passed, and the others run', async () => {
    const root = express('x', {
      'pengesa/detectors/owner.js': "export default { id: 'app.owner' };",
      'pengesa/detectors/price.js': "export default { id: 'app.price' };",
      'pengesa/detectors/made.js': 'export default make();',
    });
    const detectors = [{ id: 'app.owner', on: 'sql' as const, off: false }];
    const { code, stdout } = await doctor(root, { detectors });
    expect(code).toBe(1);
    expect(stdout).toContain('WARN  pengesa/detectors/price.js: not among the detectors that run');
    const off = await doctor(root, { detectors, config: { rules: { 'app.price': 'off' } } });
    expect(off.stdout).not.toContain('not among');
  });
});

it('init does not call a file it left alone monitor', async () => {
  const root = express('node server.js', { 'pengesa.mjs': PRELOAD });
  const { stdout } = await cli(root, 'init');
  expect(stdout).not.toContain('Mode is monitor');
  expect(stdout).toContain('The mode stays what your file says');
});
