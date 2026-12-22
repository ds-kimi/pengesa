import { type Dirent, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CODE, type Found, leadsToCode, sort } from './entry.ts';

const MADE =
  /(?:^|\/)(?:node_modules|bower_components|dist|build|out|coverage|vendor|storybook-static|\.[^/]+)$/;
const BESIDE_THE_APP =
  /(?:^|\/)(?:public|static|tests?|__tests__|__mocks__|e2e|cypress|fixtures|examples?|stories|migrations)$/;
const NOT_CODE =
  /\.(?:d\.[cm]?ts|(?:test|spec|stories|bench|min)\.[cm]?[jt]sx?|config\.[cm]?[jt]s)$/;

function list(root: string, dir: string): Dirent[] {
  try {
    return readdirSync(join(root, dir), { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * The source files of the app at `root`: no dependencies, build output,
 * tests or type declarations. A folder called `test` is left out by its
 * name, except inside `app/` and `pages/`, where a folder is a route.
 * Symbolic links are not followed, so a loop cannot hold the walk.
 */
export function findFiles(root: string): Found {
  const found: Found = {
    files: [],
    manifests: [],
    tooLarge: [],
    nextRoots: [],
    skipped: [],
    stopped: false,
  };
  const visit = (dir: string): void => {
    for (const entry of list(root, dir)) {
      const path = dir ? `${dir}/${entry.name}` : entry.name;
      const isRoute = /(?:^|\/)(?:app|pages)\//.test(path);
      const isLeftOut = MADE.test(path) || (!isRoute && BESIDE_THE_APP.test(path));
      if (/^next\.config\.[cm]?[jt]s$/.test(entry.name)) found.nextRoots.push(dir);
      if (entry.isDirectory()) {
        if (!isLeftOut) visit(path);
      } else if (entry.isSymbolicLink()) {
        if (!isLeftOut && leadsToCode(root, path)) found.skipped.push(path);
      } else if (entry.name === 'package.json') found.manifests.push(path);
      else if (entry.isFile() && CODE.test(path) && !NOT_CODE.test(path)) sort(root, path, found);
    }
  };
  visit('');
  found.files.sort();
  found.manifests.sort();
  return found;
}

export function readText(root: string, path: string): string {
  return readFileSync(join(root, path), 'utf8');
}
