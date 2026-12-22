import { type Dirent, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const MADE =
  /(?:^|\/)(?:node_modules|bower_components|dist|build|out|coverage|vendor|storybook-static|\.[^/]+)$/;
const BESIDE_THE_APP =
  /(?:^|\/)(?:public|static|tests?|__tests__|__mocks__|e2e|cypress|fixtures|examples?|stories|migrations)$/;
const NOT_CODE =
  /\.(?:d\.[cm]?ts|(?:test|spec|stories|bench|min)\.[cm]?[jt]sx?|config\.[cm]?[jt]s)$/;

/** Files past this size are bundles or generated data, not code someone reads. */
const MAX_BYTES = 400_000;
/** Enough for a large monorepo; past it, the map says it stopped. */
export const MAX_FILES = 20_000;

export interface Found {
  /** Paths from the root, with `/`, sorted. */
  files: string[];
  manifests: string[];
  /** Files that look like code and were left out for their size. */
  tooLarge: string[];
  stopped: boolean;
}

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
  const found: Found = { files: [], manifests: [], tooLarge: [], stopped: false };
  const visit = (dir: string): void => {
    for (const entry of list(root, dir)) {
      const path = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        const isRoute = /(?:^|\/)(?:app|pages)\//.test(path);
        if (!MADE.test(path) && (isRoute || !BESIDE_THE_APP.test(path))) visit(path);
      } else if (entry.name === 'package.json') found.manifests.push(path);
      else if (entry.isFile() && CODE.test(path) && !NOT_CODE.test(path)) {
        if (found.files.length >= MAX_FILES) found.stopped = true;
        else if (statSync(join(root, path)).size > MAX_BYTES) found.tooLarge.push(path);
        else found.files.push(path);
      }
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
