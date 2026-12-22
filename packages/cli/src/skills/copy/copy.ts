import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { insideProject } from '../../project/inside.ts';

/** One file of a skill and what copying it would do. */
export interface Copy {
  /** Where it goes, absolute. */
  path: string;
  /** `pengesa-forge`. */
  skill: string;
  content: string;
  change: 'new' | 'updated' | 'none';
}

/** What copying `files` into `folder` would do. Writes nothing. Throws at a link that leads out of `root`. */
export function planCopy(root: string, folder: string, files: ReadonlyMap<string, string>): Copy[] {
  return [...files].map(([name, content]) => {
    const path = insideProject(root, join(folder, name));
    const skill = name.split('/')[0] as string;
    if (!existsSync(path)) return { path, skill, content, change: 'new' };
    const same = readFileSync(path, 'utf8') === content;
    return { path, skill, content, change: same ? 'none' : 'updated' };
  });
}

export function applyCopy(copies: readonly Copy[]): void {
  for (const { path, content, change } of copies) {
    if (change === 'none') continue;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}

/** One line per skill: the strongest change among its files. */
export function copyText(copies: readonly Copy[]): string {
  const skills = [...new Set(copies.map(({ skill }) => skill))];
  return skills
    .map((name) => {
      const own = copies.filter(({ skill }) => skill === name);
      const changed = own.filter(({ change }) => change !== 'none');
      let what = 'unchanged';
      if (changed.length)
        what = own.every(({ change }) => change === 'new') ? 'new' : 'replaced by this version';
      return `    ${name.padEnd(17)} ${what}\n`;
    })
    .join('');
}
