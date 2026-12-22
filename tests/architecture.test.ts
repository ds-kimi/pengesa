import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { read, root } from './support/docs.ts';

const FILES = ['ARCHITECTURE.md', 'AGENTS.md'];
const TOP = readdirSync(root);

/** The paths a page names in backticks: those that start with something at the root. */
function pathsIn(text: string): string[] {
  const prose = text.replace(/^```[\s\S]*?^```$/gm, '');
  const words = [...prose.matchAll(/`([^`\s]+)`/g)].map((m) => m[1] as string);
  return words.filter((word) => {
    const [first = ''] = word.split('/');
    return word.includes('/') && (TOP.includes(first) || /^[a-z]+\/.*\.[a-z]+$/.test(word));
  });
}

describe('the map of the repository', () => {
  it.each(FILES)('%s names only paths that exist', (file) => {
    const paths = pathsIn(read(file));
    expect(paths.length).toBeGreaterThan(3);
    expect(paths.filter((path) => !existsSync(join(root, path)))).toEqual([]);
  });

  it('describes every package, and what it may import', () => {
    const rows = [...read('ARCHITECTURE.md').matchAll(/^\| `packages\/(\w+)` \|.*\| (.*) \|$/gm)];
    expect(rows.map((row) => row[1]).sort()).toEqual(readdirSync(join(root, 'packages')).sort());
    const allowed = read('tests/boundaries.test.ts');
    for (const [, name, may = ''] of rows) {
      const list = new RegExp(`^  ${name}: \\[([^\\]]*)\\]`, 'm').exec(allowed)?.[1] ?? '';
      const names = [...list.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
      if (name === 'pengesa') expect(may).toBe('all of them');
      else expect([name, may]).toEqual([name, names.length ? expect.any(String) : 'nothing']);
      if (name !== 'pengesa' && names.length) expect(may.split(', ').sort()).toEqual(names);
    }
  });

  it('stays short enough to be read on every task', () => {
    expect(read('ARCHITECTURE.md').split('\n').length).toBeLessThanOrEqual(200);
    expect(read('AGENTS.md').split('\n').length).toBeLessThanOrEqual(60);
    expect(read('CLAUDE.md')).toBe('@AGENTS.md\n');
  });
});
