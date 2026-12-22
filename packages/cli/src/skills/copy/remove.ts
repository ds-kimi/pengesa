import { lstatSync, readdirSync, rmdirSync, rmSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { insideProject } from '../../project/inside.ts';

/** The skills of this package present in `folder`. */
export function presentIn(folder: string, files: ReadonlyMap<string, string>): string[] {
  const names = new Set([...files.keys()].map((name) => name.split('/')[0] as string));
  // `lstat`: a link whose target was removed first is still there to take out.
  const isThere = (path: string) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;
  return [...names].map((name) => join(folder, name)).filter(isThere);
}

/** Removes `folder` and the folders in it that hold nothing. Returns the files that stay. */
function removeEmpty(folder: string): string[] {
  const kept = readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? removeEmpty(path) : [path];
  });
  if (!kept.length) rmdirSync(folder);
  return kept;
}

/**
 * Takes the skills out of `folder`: the files that came with this package,
 * and nothing somebody put next to them. Returns what it left.
 */
export function removeFrom(
  root: string,
  folder: string,
  files: ReadonlyMap<string, string>,
): string[] {
  // `npx skills add` links a folder instead of copying it: the link goes, its target is not ours.
  const [links, folders] = [true, false].map((wanted) =>
    presentIn(folder, files).filter((path) => lstatSync(path).isSymbolicLink() === wanted),
  ) as [string[], string[]];
  for (const link of links) unlinkSync(link);
  if (!folders.length) return [];
  // The folder of each file, and not the file: removing a link leaves its target alone.
  const paths = [...files.keys()].map((name) => join(folder, name));
  for (const path of paths) insideProject(root, dirname(path));
  for (const path of paths) rmSync(path, { force: true });
  return folders.flatMap(removeEmpty);
}
