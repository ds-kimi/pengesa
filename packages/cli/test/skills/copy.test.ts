import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { link } from '../support/link.ts';
import { cli, cliWith, project, snapshotFiles } from '../support/project.ts';

const SOURCE = join(import.meta.dirname, '../../../../skills');
const APP = { 'package.json': '{"name":"app"}' };
const YES = [true];

/** The folders that hold a copy, checked to be the skills of the repository to the byte. */
function copies(root: string): string[] {
  const shipped = snapshotFiles(SOURCE);
  const files = snapshotFiles(root);
  const folders = ['.agents/skills', '.claude/skills', 'own'];
  return folders.filter((folder) => {
    const under = Object.entries(files).filter(([name]) => name.startsWith(`${folder}/`));
    if (!under.length) return false;
    const names = under.map(([name, text]) => [name.slice(folder.length + 1), text]);
    expect(Object.fromEntries(names)).toEqual(shipped);
    return true;
  });
}

describe('pengesa skills', () => {
  it('copies into both folders when nothing says which agent is used', async () => {
    const root = project(APP);
    const { code, stdout } = await cliWith(YES, root, 'skills');
    expect(code).toBe(0);
    expect(stdout).toContain('Copy these skills into the project?');
    expect(stdout).toContain('Use the pengesa-forge skill.');
    expect(copies(root)).toEqual(['.agents/skills', '.claude/skills']);
  });

  it.each([
    ['CLAUDE.md', '.claude/skills'],
    ['.claude/settings.json', '.claude/skills'],
    ['AGENTS.md', '.agents/skills'],
    ['.cursor/rules/a.mdc', '.agents/skills'],
  ])('with %s, copies into %s only', async (sign, folder) => {
    const root = project({ ...APP, [sign]: 'x\n' });
    await cliWith(YES, root, 'skills');
    expect(copies(root)).toEqual([folder]);
  });

  it('writes nothing on a no, on a dry run, and when there is nobody to ask', async () => {
    const root = project(APP);
    const refused = await cliWith([false], root, 'skills');
    expect(refused).toMatchObject({ code: 0 });
    expect(refused.stdout).toContain('Nothing written');
    expect((await cli(root, 'skills', '--dry-run')).code).toBe(0);
    const alone = await cli(root, 'skills');
    expect(alone.code).toBe(1);
    expect(alone.stderr).toContain('--yes');
    expect(snapshotFiles(root)).toEqual(APP);
  });

  it('brings an older copy up to date, says so first, and then has nothing to ask', async () => {
    const root = project(APP);
    await cli(root, 'skills', '--yes', '--dir', 'own');
    writeFileSync(join(root, 'own/pengesa-code/SKILL.md'), 'an older text');
    const { stdout } = await cliWith(YES, root, 'skills', '--dir', 'own');
    expect(stdout).toMatch(/pengesa-code +replaced by this version/);
    expect(stdout).toMatch(/pengesa-setup +unchanged/);
    expect(copies(root)).toEqual(['own']);
    const again = await cli(root, 'skills', '--dir', 'own');
    expect(again.code).toBe(0);
    expect(again.stdout).not.toContain('Copy these');
  });

  it('does not follow a link out of the project', async () => {
    const root = project(APP);
    const elsewhere = project({});
    link(elsewhere, join(root, '.claude'));
    const { code, stderr } = await cli(root, 'skills', '--yes');
    expect(code).toBe(1);
    expect(stderr).toContain('.claude/skills is a link that leads out of this project');
    link(join(elsewhere, 'missing.md'), join(root, 'AGENTS.md'));
    expect((await cli(root, 'skills', '--remove', '--yes')).code).toBe(1);
    expect(snapshotFiles(elsewhere)).toEqual({});
  });

  it('--remove takes out what came with it, and leaves what somebody added', async () => {
    const root = project(APP);
    await cli(root, 'skills', '--yes');
    const mine = '.claude/skills/pengesa-code/mine.md';
    writeFileSync(join(root, mine), 'my notes');
    mkdirSync(join(root, '.claude/skills/other'));
    writeFileSync(join(root, '.claude/skills/other/SKILL.md'), 'other');
    expect((await cliWith([false], root, 'skills', '--remove')).code).toBe(0);
    expect(Object.keys(snapshotFiles(root)).length).toBeGreaterThan(20);
    const { stdout } = await cliWith(YES, root, 'skills', '--remove');
    expect(stdout).toContain(`left, not from pengesa: ${mine}`);
    expect(snapshotFiles(root)).toEqual({
      ...APP,
      [mine]: 'my notes',
      '.claude/skills/other/SKILL.md': 'other',
    });
    const again = await cli(project(APP), 'skills', '--remove');
    expect(again.stdout).toContain('No skill and no block');
  });

  it('--remove takes out links made by another installer', async () => {
    const root = project(APP);
    await cli(root, 'skills', '--yes', '--dir', '.agents/skills');
    mkdirSync(join(root, '.claude/skills'), { recursive: true });
    const planted = '.claude/skills/pengesa-code';
    link('../../.agents/skills/pengesa-code', join(root, planted));
    expect(readFileSync(join(root, planted, 'SKILL.md'), 'utf8')).toContain('name: pengesa-code');
    await cli(root, 'skills', '--remove', '--yes');
    expect(snapshotFiles(root)).toEqual(APP);
  });
});
