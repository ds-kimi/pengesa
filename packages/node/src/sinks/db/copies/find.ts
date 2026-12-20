import { readdirSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { resolveDriver } from '../resolve.ts';

/** Sub-folders of `dir`, or none when it cannot be read. */
function list(dir: string): string[] {
  try {
    return readdirSync(dir).map((name) => join(dir, name));
  } catch {
    return [];
  }
}

/** Undefined for a folder that is not there. */
function realPath(dir: string): string | undefined {
  try {
    return realpathSync(dir);
  } catch {
    return undefined;
  }
}

/**
 * The folder of package `id` that holds `file`. Walked with `node:path`,
 * not by searching for `/node_modules/`: Windows paths use `\\`, and a
 * search for `/` there found no copy at all, so `pg` went unhooked.
 */
function packageDir(file: string, id: string): string | undefined {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    if (basename(dir) === id && basename(dirname(dir)) === 'node_modules') return dir;
  }
  return undefined;
}

/** The packages one level inside `modules`, scoped ones included. */
function packagesIn(modules: string): string[] {
  return list(modules).flatMap((dir) =>
    dir.includes('@') && !dir.endsWith('.pnpm') ? list(dir) : [dir],
  );
}

/**
 * Every folder holding driver `id` that the application at `root` could
 * load: the one it resolves to (by the path it is loaded from, so the
 * module is the one the app gets), then the copies nested in another
 * package's `node_modules` and in pnpm's store. A pnpm link and its target
 * count once. A copy loaded through a path outside these is
 * out of reach.
 */
export function driverCopies(root: string, id: string): string[] {
  const file = resolveDriver(root, id);
  const main = file && packageDir(file, id);
  const modules = join(root, 'node_modules');
  const nested = packagesIn(modules).map((dir) => join(dir, 'node_modules', id));
  const store = list(join(modules, '.pnpm'))
    .filter((dir) => basename(dir).startsWith(`${id}@`))
    .map((dir) => join(dir, 'node_modules', id));
  const byRealPath = new Map<string, string>();
  for (const dir of [main, ...nested, ...store]) {
    const real = dir && realPath(dir);
    if (dir && real && !byRealPath.has(real)) byRealPath.set(real, dir);
  }
  return [...byRealPath.values()];
}
