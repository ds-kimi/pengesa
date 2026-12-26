import { type Dirent, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isBeside, NEVER } from './beside.ts';
import { CODE, type Found, leadsToCode, MAX_FILES, sort } from './entry.ts';

const NOT_CODE =
  /\.(?:d\.[cm]?ts|(?:test|spec|stories|bench|min)\.[cm]?[jt]sx?|config\.[cm]?[jt]s)$/;

const NOT_READ = /\.(?:d\.[cm]?ts|min\.[cm]?js)$/;

function list(root: string, dir: string, found: Found): Dirent[] {
  try {
    return readdirSync(join(root, dir), { withFileTypes: true });
  } catch {
    found.skipped.push(dir || '.');
    return [];
  }
}

/**
 * The source files of the app at `root`: no dependencies, build output,
 * tests or type declarations. A folder called `test` or `build` is left out
 * by its name, except inside `app/` and `pages/`, where a folder is a route.
 * What is left out is kept `aside`: `routes/public/` may be code of the app.
 * Symbolic links are not followed, so a loop cannot hold the walk.
 */
export function findFiles(root: string): Found {
  const found: Found = {
    files: [],
    manifests: [],
    tooLarge: [],
    nextConfigs: [],
    aside: [],
    skipped: [],
    stopped: false,
  };
  const visit = (dir: string, isAside: boolean): void => {
    const entries = list(root, dir, found);
    // `packages/app/dist` is build output, `app/api/build` a route.
    const isPackage = entries.some(({ name }) => name === 'package.json');
    for (const entry of entries) {
      const path = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!NEVER.test(path)) visit(path, isAside || isBeside(path, isPackage));
      } else if (entry.isSymbolicLink()) {
        if (!isAside && !NEVER.test(path) && leadsToCode(root, path)) found.skipped.push(path);
      } else if (entry.isFile()) place(root, path, isAside, found);
    }
  };
  visit('', false);
  found.files.sort();
  found.manifests.sort();
  return found;
}

function place(root: string, path: string, isAside: boolean, found: Found): void {
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (!isAside && /^next\.config\.[cm]?[jt]s$/.test(name)) found.nextConfigs.push(path);
  if (!isAside && name === 'package.json') found.manifests.push(path);
  else if (!CODE.test(path) || NOT_READ.test(path)) return;
  else if (!isAside && !NOT_CODE.test(path)) sort(root, path, found);
  else if (found.aside.length < MAX_FILES) found.aside.push(path);
}

export function readText(root: string, path: string): string {
  return readFileSync(join(root, path), 'utf8');
}
