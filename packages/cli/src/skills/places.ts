import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

/** What Claude Code reads, and what the other agents read. Neither reads both. */
export const CLAUDE = '.claude/skills';
export const SHARED = '.agents/skills';

const OTHERS = ['.agents', '.codex', '.cursor', '.opencode', 'AGENTS.md'];

/** The folders to copy into: those of the agents this project shows signs of, else both. */
export function skillFolders(root: string): string[] {
  const has = (names: readonly string[]) => names.some((name) => existsSync(join(root, name)));
  const claude = has(['.claude', 'CLAUDE.md']);
  const others = has(OTHERS);
  if (claude === others) return [SHARED, CLAUDE];
  return [claude ? CLAUDE : SHARED];
}

/** The nearest folder above `path` that exists, with links followed. */
function realParent(path: string): string {
  if (existsSync(path)) return realpathSync(path);
  // `lstat`: a link to nothing is there too, and would be written through. It is inside no folder.
  if (lstatSync(path, { throwIfNoEntry: false })) return '';
  return realParent(dirname(path));
}

/**
 * Refuses a path that a link leads out of the project: a repository that
 * was just cloned may hold one to anywhere on the disk.
 */
export function insideProject(root: string, path: string): string {
  const full = resolve(root, path);
  if (`${realParent(full)}${sep}`.startsWith(`${realParent(root)}${sep}`)) return full;
  const name = relative(root, full);
  throw new Error(`${name} is a link that leads out of this project. Name the folder with --dir.`);
}

/** What the links in `folder` must stay inside: the project, or a folder named with `--dir` outside it. */
export function boundsOf(root: string, folder: string): string {
  return folder.startsWith(join(root, sep)) ? root : folder;
}
