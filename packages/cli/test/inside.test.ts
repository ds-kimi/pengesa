import { mkdirSync, symlinkSync } from 'node:fs';
import { join, parse } from 'node:path';
import { describe, expect, it } from 'vitest';
import { boundsOf, insideProject } from '../src/project/inside.ts';
import { project } from './support/project.ts';

// A junction is the link Windows lets anybody make; elsewhere the word is ignored.
const link = (target: string, path: string) => symlinkSync(target, path, 'junction');

describe('what counts as inside the project', () => {
  it('is everything, for a project at the root of the disk', () => {
    const { root } = parse(process.cwd());
    expect(insideProject(root, process.cwd())).toBe(process.cwd());
    expect(boundsOf(root, process.cwd())).toBe(root);
  });

  it('is not what a link leads to outside, nor a folder whose name begins the same', () => {
    const root = project({ 'app/x': '', 'app-old/x': '' });
    link(join(root, 'app-old'), join(root, 'app/away'));
    link(join(root, 'gone'), join(root, 'app/nowhere'));
    for (const name of ['away', 'away/new.md', 'nowhere', 'nowhere/new.md', '..', '../app-old'])
      expect(() => insideProject(join(root, 'app'), name)).toThrow('leads out of this project');
    expect(insideProject(join(root, 'app'), '..new.md')).toBe(join(root, 'app/..new.md'));
  });

  it.runIf(process.platform === 'win32')('does not depend on the case of a link', () => {
    const root = project({});
    mkdirSync(join(root, 'shared'));
    link(join(root, 'shared').toUpperCase(), join(root, 'skills'));
    expect(insideProject(root, 'skills/new.md')).toBe(join(root, 'skills/new.md'));
  });
});
