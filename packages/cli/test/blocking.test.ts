import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StatusSnapshot } from '@pengesa/node/internal';
import { describe, expect, it } from 'vitest';
import { renderMain } from '../src/dashboard/view/page.ts';
import { cli, json, project } from './support/project.ts';

const status = (over: Partial<StatusSnapshot>): StatusSnapshot => ({
  schema: 1,
  pid: process.pid,
  root: '/app',
  version: '0.0.0',
  startedAt: '2026-12-19T10:00:00.000Z',
  updatedAt: '2026-12-19T10:05:00.000Z',
  config: {},
  mode: 'block',
  forcedByEnv: false,
  trustProxy: false,
  rateLimits: 0,
  store: 'memory',
  hooks: [
    { name: 'http.dispatch', status: 'active', calls: 2 },
    { name: 'pg', status: 'active', calls: 2 },
    { name: 'mongodb', status: 'not-on-disk', calls: 0 },
    { name: 'fs', status: 'installed', calls: 0 },
  ],
  callsWithoutContext: 0,
  requests: { seen: 2, forwarded: 0 },
  ...over,
});

async function doctor(over: Partial<StatusSnapshot>) {
  const root = project({ 'package.json': json({ dependencies: { express: '5.0.0' } }) });
  writeFileSync(join(root, 's.json'), JSON.stringify(status(over)));
  return cli(root, 'doctor', '--status', 's.json');
}

describe('doctor on what really blocks', () => {
  it('warns when mode is block and no detection rule blocks, with the lines to paste', async () => {
    const { code, stdout } = await doctor({});
    expect(code).toBe(1);
    expect(stdout).toContain('WARN  mode block, but no detection rule blocks');
    expect(stdout).toContain('sqli.sink (pg), path.sink (fs)');
    expect(stdout).toContain("rules: { 'sqli.sink': 'block', 'path.sink': 'block' }");
    expect(stdout).not.toContain('nosqli.sink');
  });

  it('says which rules block and which only report or are off', async () => {
    const one = await doctor({ config: { rules: { 'sqli.sink': 'block' } } });
    expect(one.code).toBe(0);
    expect(one.stdout).toContain('ok    mode block: sqli.sink (pg) blocks');
    expect(one.stdout).toContain('note  only reported: path.sink (fs)');
    const off = await doctor({ config: { rules: { 'sqli.sink': 'block', 'path.sink': 'off' } } });
    expect(off.stdout).toContain('note  switched off: path.sink (fs)');
  });

  it('does not say that monitor blocks nothing when one rule does', async () => {
    const { stdout } = await doctor({
      mode: 'monitor',
      config: { rules: { 'sqli.sink': 'block' } },
    });
    expect(stdout).toContain('mode monitor, but sqli.sink (pg) blocks');
    const plain = await doctor({ mode: 'monitor' });
    expect(plain.stdout).toContain("mode: 'block'");
    expect(plain.stdout).toContain("rules: { 'sqli.sink': 'block', 'path.sink': 'block' }");
  });
});

describe('dashboard on what really blocks', () => {
  it('warns as doctor does', () => {
    const warning = 'no detection rule blocks';
    expect(renderMain([], {}, status({})).html).toContain(warning);
    const config = { rules: { 'sqli.sink': 'block' as const } };
    expect(renderMain([], {}, status({ config })).html).not.toContain(warning);
  });

  it('does not say "Now" of an app that has stopped', () => {
    const detectors = [{ id: 'app.a', on: 'sql' as const, off: false }];
    const app = status({ detectors });
    expect(renderMain([], {}, { ...app, alive: false }).html).toContain(
      '<th>Before it stopped</th>',
    );
    expect(renderMain([], {}, { ...app, alive: true }).html).toContain('<th>Now</th>');
  });
});
