import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, project, snapshotFiles } from '../support/project.ts';

const CODE = '.claude/skills/pengesa-code';

/** An app with a link at `path`, as a cloned repository may hold one. */
function linked(path: string, target: string): string {
  const root = project({ 'package.json': '{"name":"app"}', 'pengesa/RULES.md': '# Rules\n' });
  mkdirSync(join(root, path, '..'), { recursive: true });
  symlinkSync(target, join(root, path));
  return root;
}

describe('pengesa skills, with a link planted in the project', () => {
  it.each([
    ['a skill', CODE, ''],
    ['a folder of one', `${CODE}/references`, ''],
    ['a file', `${CODE}/SKILL.md`, 'notes.md'],
    ['a file that is not there', `${CODE}/SKILL.md`, 'missing.md'],
  ])('does not write or remove through %s', async (_, path, name) => {
    const own = { 'notes.md': 'mine', 'SKILL.md': 'mine', 'detectors.md': 'mine' };
    const elsewhere = project(own);
    const root = linked(path, join(elsewhere, name));
    const added = await cli(root, 'skills', '--yes');
    expect(added.code).toBe(1);
    expect(added.stderr).toContain('is a link that leads out of this project');
    await cli(root, 'skills', '--remove', '--yes');
    expect(snapshotFiles(elsewhere)).toEqual(own);
  });

  it('does not make a CLAUDE.md through a link to nothing', async () => {
    const elsewhere = project({});
    const root = linked('CLAUDE.md', join(elsewhere, 'missing.md'));
    mkdirSync(join(root, '.claude'));
    expect((await cli(root, 'skills', '--instructions', '--yes')).code).toBe(1);
    expect(snapshotFiles(elsewhere)).toEqual({});
  });

  it('follows a link that stays inside', async () => {
    const root = linked(CODE, '../../.agents/skills/pengesa-code');
    mkdirSync(join(root, '.agents/skills/pengesa-code'), { recursive: true });
    expect((await cli(root, 'skills', '--yes')).code).toBe(0);
  });
});
