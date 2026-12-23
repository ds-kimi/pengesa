import type { Dirent } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { shippedFiles } from '../../src/skills/shipped.ts';

// Yarn Plug'n'Play leaves the package in its archive and answers for `node:fs`.
// Its entries say where they are from the folder that was read, not from the root.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  const readdirSync = (folder: string, options: { withFileTypes?: boolean }) => {
    const found = fs.readdirSync(folder, options as never) as unknown as Array<Dirent | string>;
    return found.map((entry) =>
      typeof entry === 'string'
        ? entry
        : Object.assign(entry, { parentPath: entry.parentPath.slice(folder.length + 1) || '.' }),
    );
  };
  return { ...fs, readdirSync };
});

it('reads the skills from an archive of Yarn', () => {
  const files = shippedFiles();
  expect([...files.keys()]).toContain('pengesa-setup/SKILL.md');
  expect(files.get('pengesa-setup/SKILL.md')).toContain('name: pengesa-setup');
});
