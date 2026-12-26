import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

/** The nearest folder above `path` that exists, with links followed. Undefined below a link to nothing. */
function realParent(path: string): string | undefined {
  if (existsSync(path)) return realpathSync(path);
  // `lstat`: a link to nothing is there too, and would be written through. It is inside no folder.
  if (lstatSync(path, { throwIfNoEntry: false })) return undefined;
  return realParent(dirname(path));
}

/**
 * Whether `path` is `root` or below it, links followed. Asked of `relative`
 * and not of the texts: on Windows a link may write `E:` where the terminal
 * says `e:`, and the root of a disk ends with a separator of its own.
 */
function isBelow(root: string, path: string): boolean {
  const [from, to] = [realParent(root), realParent(path)];
  if (from === undefined || to === undefined) return false;
  const way = relative(from, to);
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

/**
 * Refuses a path that a link leads out of the project: a repository that
 * was just cloned may hold one to anywhere on the disk.
 */
export function insideProject(root: string, path: string): string {
  const full = resolve(root, path);
  if (isBelow(root, full)) return full;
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
  return isBelow(root, folder) ? root : folder;
}

/** Writes a file of the project, and its folder, unless a link leads it elsewhere. */
export function writeInside(root: string, path: string, text: string): void {
  const file = insideProject(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
