import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../../src/index.ts';
import { BLOCK, withBlock, withoutBlock } from '../../src/skills/block/text.ts';
import { cli, cliWith, project, snapshotFiles } from '../support/project.ts';

const RULES = { 'package.json': '{"name":"app"}', 'pengesa/RULES.md': '# Rules of this app\n' };
const instructions = (root: string, ...more: string[]) =>
  cli(root, 'skills', '--instructions', '--yes', ...more);

/** The project after the block went in, without the files it had already. */
async function written(files: Record<string, string>): Promise<Record<string, string>> {
  const root = project({ ...RULES, ...files });
  expect(await instructions(root)).toMatchObject({ code: 0 });
  const after = snapshotFiles(root);
  // Once more changes nothing, and taking it out gives every byte back.
  await instructions(root);
  expect(snapshotFiles(root)).toEqual(after);
  await cli(root, 'skills', '--remove', '--yes');
  expect(snapshotFiles(root)).toEqual({ ...RULES, ...files });
  return Object.fromEntries(
    Object.entries(after).filter(([name, text]) => !(name in RULES) && files[name] !== text),
  );
}

describe('the block for coding agents', () => {
  it('is at most 15 lines', () => {
    expect(BLOCK.split('\n').length).toBeLessThanOrEqual(15);
  });

  it.each([
    ['a usual file', '# App\n\nUse pnpm.\n'],
    ['no line end at the end', '# App'],
    ['several blank lines at the end', '# App\n\n\n'],
    ['a blank line at the start', '\n# App\n'],
    ['Windows line ends', '# App\r\n\r\nUse pnpm.\r\n'],
    ['Windows, no line end at the end', '# App\r\nUse pnpm.'],
    ['a byte order mark', '\uFEFF# App\n'],
    ['one line end', '\n'],
    ['nothing', ''],
  ])('goes in and out of %s without a trace', (_, text) => {
    const added = withBlock(text, 'AGENTS.md');
    expect(added.startsWith(text)).toBe(true);
    expect(added.replaceAll('\r\n', '\n')).toContain(BLOCK);
    expect(/(?<!\r)\n/.test(added)).toBe(!text.includes('\r\n'));
    expect(withBlock(added, 'AGENTS.md')).toBe(added);
    expect(withoutBlock(added, 'AGENTS.md')).toBe(text);
  });

  it('is brought up to date where it is, with the rest left alone', () => {
    const old =
      'before\n\n<!-- pengesa:start -->\nan older text\n<!-- pengesa:end -->\n\nafter \t\n';
    const updated = withBlock(old, 'AGENTS.md');
    expect(updated).toBe(`before\n\n${BLOCK}\n\nafter \t\n`);
    expect(withoutBlock(updated, 'AGENTS.md')).toBe('before\n\nafter \t\n');
  });

  it.each([
    ['no end', '<!-- pengesa:start -->\nmine\n'],
    ['the end first', '<!-- pengesa:end -->\nmine\n<!-- pengesa:start -->\n'],
    ['two of them', `${BLOCK}\n\nmine\n\n${BLOCK}\n`],
  ])('is refused with %s, and the file is not touched', async (_, text) => {
    const files = { ...RULES, 'AGENTS.md': text };
    const root = project(files);
    for (const option of ['--instructions', '--remove']) {
      const { code, stderr } = await cli(root, 'skills', option, '--yes');
      expect(code).toBe(1);
      expect(stderr).toContain('AGENTS.md');
    }
    expect(snapshotFiles(root)).toEqual(files);
  });

  it('goes where the agents of the project read', async () => {
    const own = '# Mine\n';
    expect(Object.keys(await written({}))).toEqual(['AGENTS.md']);
    expect(Object.keys(await written({ 'AGENTS.md': own }))).toEqual(['AGENTS.md']);
    expect(Object.keys(await written({ 'CLAUDE.md': own }))).toEqual(['CLAUDE.md']);
    expect(Object.keys(await written({ '.claude/CLAUDE.md': own }))).toEqual(['.claude/CLAUDE.md']);
    const both = await written({ 'AGENTS.md': own, 'CLAUDE.md': own.repeat(2) });
    expect(Object.keys(both).sort()).toEqual(['AGENTS.md', 'CLAUDE.md']);
    const imported = await written({ 'AGENTS.md': own, 'CLAUDE.md': `@AGENTS.md\n${own}` });
    expect(Object.keys(imported)).toEqual(['AGENTS.md']);
  });

  it('is reached from a new CLAUDE.md when only the folder of Claude Code is there', async () => {
    const files = await written({ '.claude/settings.json': '{}' });
    expect(files).toEqual({ 'AGENTS.md': `${BLOCK}\n`, 'CLAUDE.md': '@AGENTS.md\n' });
  });

  it('is shown first, and a no leaves everything as it was', async () => {
    const files = { ...RULES, 'CLAUDE.md': '# Mine\n' };
    const root = project(files);
    const { code, stdout } = await cliWith([false], root, 'skills', '--instructions');
    expect(code).toBe(0);
    expect(stdout).toContain('Finish with `npx pengesa forge check --changed`');
    expect(stdout).toMatch(/CLAUDE\.md +the rest of the file stays as it is/);
    expect(stdout).toContain('Write this block?');
    expect((await cli(root, 'skills', '--instructions')).code).toBe(1);
    expect(snapshotFiles(root)).toEqual(files);
  });

  it('is offered after the skills once there are rules to read, as a question of its own', async () => {
    const without = await cliWith([true, true], project({ 'package.json': '{}' }), 'skills');
    expect(without.stdout).not.toContain('Write this block?');
    const root = project(RULES);
    await cliWith([true, false], root, 'skills');
    const files = snapshotFiles(root);
    expect(files['.agents/skills/pengesa-code/SKILL.md']).toBeDefined();
    expect(files['AGENTS.md']).toBeUndefined();
  });

  it('is refused while there are no rules to point at', async () => {
    const { code, stderr } = await instructions(project({ 'package.json': '{}' }));
    expect(code).toBe(1);
    expect(stderr).toContain('no pengesa/RULES.md yet');
  });

  it('leaves alone a file it could not write back as it was', async () => {
    const root = project(RULES);
    const latin = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
    writeFileSync(join(root, 'AGENTS.md'), latin);
    const { code, stderr } = await instructions(root);
    expect(code).toBe(1);
    expect(stderr).toContain('AGENTS.md is not UTF-8');
    expect(readFileSync(join(root, 'AGENTS.md')).equals(latin)).toBe(true);
  });
});

describe('a file that changes while the question is open', () => {
  it.each([
    ['--instructions', '# App\n'],
    ['--remove', withBlock('# App\n', 'AGENTS.md')],
  ])('is left as it is by %s, with everything else', async (option, before) => {
    const skill = '.agents/skills/pengesa-code/SKILL.md';
    const root = project({ ...RULES, 'AGENTS.md': before, [skill]: 'x' });
    const io = { out: () => {}, err: (text: string) => said.push(text) };
    const said: string[] = [];
    const ask = async () => {
      writeFileSync(join(root, 'AGENTS.md'), `${before}Added in an editor.\n`);
      return true;
    };
    expect(await run(['skills', option], { ...io, ask }, root)).toBe(1);
    expect(said.join('')).toContain('AGENTS.md changed in the meantime');
    expect(snapshotFiles(root)).toEqual({
      ...RULES,
      'AGENTS.md': `${before}Added in an editor.\n`,
      [skill]: 'x',
    });
  });
});
