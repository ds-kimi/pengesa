import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { pendingChangesets } from '../../scripts/features/checks/changesets.ts';

// The first step of a release, on a small copy: `changeset version` once
// stopped half way, with the version written and every changeset still there.

const root = join(import.meta.dirname, '../..');
let copy = '';

beforeAll(() => {
  copy = mkdtempSync(join(tmpdir(), 'pengesa-release-'));
  for (const file of ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'biome.json']) {
    cpSync(join(root, file), join(copy, file));
  }
  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'), 'junction');
  mkdirSync(join(copy, 'packages/pengesa'), { recursive: true });
  writeFileSync(
    join(copy, 'packages/pengesa/package.json'),
    '{ "name": "pengesa", "version": "1.2.3" }\n',
  );
  mkdirSync(join(copy, '.changeset'));
  for (const file of ['config.json', 'README.md']) {
    cpSync(join(root, '.changeset', file), join(copy, '.changeset', file));
  }
  writeFileSync(join(copy, '.changeset/new.md'), '---\n"pengesa": minor\n---\n\nSomething new.\n');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: copy });
});

afterAll(() => rmSync(copy, { recursive: true, force: true }));

it('takes every changeset into the changelog and gives the version', () => {
  expect(pendingChangesets(copy)).toEqual(['.changeset/new.md']);
  const cli = join(root, 'node_modules/@changesets/cli/bin.js');
  execFileSync(process.execPath, [cli, 'version'], { cwd: copy, stdio: 'pipe' });
  expect(pendingChangesets(copy)).toEqual([]);
  const read = (file: string) => readFileSync(join(copy, 'packages/pengesa', file), 'utf8');
  expect(read('package.json')).toContain('"version": "1.3.0"');
  expect(read('CHANGELOG.md')).toContain('Something new.');
}, 60_000);
