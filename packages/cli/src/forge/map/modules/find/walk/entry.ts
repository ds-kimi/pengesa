import { accessSync, constants, statSync } from 'node:fs';
import { join } from 'node:path';

export const CODE: RegExp = /\.(?:[cm]?[jt]s|[jt]sx)$/;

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
  /** Every `next.config`. */
  nextConfigs: string[];
  /** Code left out by its name or its folder: read only when code of the app imports it. */
  aside: string[];
  /** Links to code, and files and folders that may not be read. */
  skipped: string[];
  stopped: boolean;
}

/** True for a link to a folder or to a file of code. One that leads nowhere is neither. */
export function leadsToCode(root: string, path: string): boolean {
  const to = statSync(join(root, path), { throwIfNoEntry: false });
  return to?.isDirectory() === true || (to?.isFile() === true && CODE.test(path));
}

/** Puts a file of code where it belongs: to read, too large, or not allowed to be read. */
export function sort(root: string, path: string, found: Found): void {
  try {
    accessSync(join(root, path), constants.R_OK);
    if (found.files.length >= MAX_FILES) found.stopped = true;
    else if (statSync(join(root, path)).size > MAX_BYTES) found.tooLarge.push(path);
    else found.files.push(path);
  } catch {
    found.skipped.push(path);
  }
}
