import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';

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
  const name = relative(root, full).split(sep).join('/');
  throw new Error(
    `${name} is a link that leads out of this project. Remove it, or name another folder.`,
  );
}

/**
 * What the links below `folder`, which the user named, must stay inside:
 * the project, or the folder itself when it is somewhere else.
 */
export function boundsOf(root: string, folder: string): string {
  return `${realParent(folder)}${sep}`.startsWith(`${realParent(root)}${sep}`) ? root : folder;
}

/** Writes a file of the project, and its folder, unless a link leads it elsewhere. */
export function writeInside(root: string, path: string, text: string): void {
  const file = insideProject(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
