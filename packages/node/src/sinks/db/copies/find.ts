import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { resolveDriver } from '../resolve.ts';
import { nestedModules } from './modules.ts';

/** Undefined for a folder that is not there. */
function realPath(dir: string): string | undefined {
  // Asked for in every package of the application: no error is built for a miss.
  return existsSync(dir) ? realpathSync(dir) : undefined;
}

/**
 * The folder of package `id` that holds `file`. Walked with `node:path`,
 * not by searching for `/node_modules/`: Windows paths use `\\`, and a
 * search for `/` there found no copy at all, so `pg` went unhooked.
 */
function packageDir(file: string | undefined, id: string): string | undefined {
  if (!file) return undefined;
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    if (basename(dir) === id && basename(dirname(dir)) === 'node_modules') return dir;
  }
  return undefined;
}

/** The copy that package `through` of the application loads. */
function copyThrough(root: string, through: string, id: string): string | undefined {
  const file = resolveDriver(root, through);
  return file && packageDir(resolveDriver(dirname(file), id), id);
}

/**
 * Every folder holding driver `id` that the application at `root` could
 * load: the one it resolves to (by the path it is loaded from, so the
 * module is the one the app gets), the one each package of `through`
 * resolves to, wherever a workspace keeps it, then the copies nested in
 * another package's `node_modules` and in pnpm's store. A pnpm link and its
 * target count once. A copy loaded through a path outside these is
 * out of reach.
 */
export function driverCopies(root: string, id: string, ...through: string[]): string[] {
  const main = packageDir(resolveDriver(root, id), id);
  const led = through.map((name) => copyThrough(root, name, id));
  const nested = nestedModules(root).map((dir) => join(dir, id));
  const byRealPath = new Map<string, string>();
  for (const dir of [main, ...led, ...nested]) {
    const real = dir && realPath(dir);
    if (dir && real && !byRealPath.has(real)) byRealPath.set(real, dir);
  }
  return [...byRealPath.values()];
}
